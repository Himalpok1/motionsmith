const fs = require("node:fs/promises")
const { availableParallelism, totalmem } = require("node:os")
const { join, dirname, basename } = require("node:path")
const { app, dialog, shell } = require("electron")
const { progress } = require("./progress.cjs")
const { spawn } = require("node:child_process")
const { randomUUID } = require("node:crypto")
const { hash } = require("./history.cjs")
const { atomic, probe, directory, videoAssets } = require("./projects.cjs")
const { timeline } = require("./timeline.cjs")
const { identify, renders, publish, quality } = require("./export-cache.cjs")
const { complete } = require("./inputs.cjs")
const { note } = require("./timings.cjs")
const { previews: smallMovies } = require("./preview.cjs")
const index = (r) => join(r.dir, "index.html")

async function expectsAudio(record) {
  const { parse } = await import("parse5")
  const sources = videoAssets(record.video)
  function audible(node) {
    const attrs = Object.fromEntries(
      (node.attrs || []).map((a) => [a.name, a.value])
    )
    if (!("muted" in attrs) && attrs["data-volume"] !== "0") {
      if (node.tagName === "audio" && attrs.src) return true
      if (
        node.tagName === "video" &&
        sources.some(
          (a) =>
            a.hasAudio &&
            (attrs.src === "assets/" + a.media ||
              attrs["data-chop-original"] === a.media)
        )
      )
        return true
    }
    return node.childNodes?.some(audible)
  }
  return audible(parse(await fs.readFile(index(record), "utf8")))
}
// Effects are rendered into a new clip, which takes a while.
const slow = (change) =>
  change.action === "effects" ||
  (change.action === "batch" &&
    Array.isArray(change.changes) &&
    change.changes.some((c) => c?.action === "effects"))
// Each worker is a browser of its own that draws part of the video. Four is
// quickest on a Mac with room for them. HyperFrames measures smaller Macs and
// picks a safe number itself.
const workers = (cores = availableParallelism(), memory = totalmem()) =>
  cores >= 8 && memory >= 16 * 2 ** 30 ? "4" : "auto"
// Makes the video in `tmp` and checks it. Nothing else can see it until then.
function render(record, tmp, notify, key, now, grade = quality) {
  const cli = join(
    dirname(require.resolve("hyperframes/package.json")),
    "bin/hyperframes.mjs"
  )
  const env = {
    ...process.env,
    PATH: process.env.PATH + ":/opt/homebrew/bin:/usr/local/bin",
    ELECTRON_RUN_AS_NODE: "1",
    HYPERFRAMES_NO_TELEMETRY: "1",
  }
  if (!env.HYPERFRAMES_BROWSER_PATH) notify({ preparing: true })
  const child = spawn(
    process.execPath,
    [
      cli,
      "render",
      record.dir,
      "--output",
      tmp,
      "--workers",
      workers(),
      "--quality",
      grade,
    ],
    { env, detached: true, stdio: ["ignore", "pipe", "pipe"] }
  )
  let stopped = false,
    tail = "",
    percent = 0
  const output = (data) => {
    tail = (tail + data).slice(-3000)
    for (const match of tail.matchAll(/"pct":(\d+)/g)) {
      if (+match[1] > percent) {
        percent = +match[1]
        notify({ percent, preparing: false })
      }
    }
  }
  child.stdout.on("data", output)
  child.stderr.on("data", output)
  const done = new Promise((resolve, reject) => {
    child.once("error", reject)
    child.once("close", (code) => {
      if (stopped) reject(Error("Export cancelled"))
      else if (
        code !== 0 &&
        /chrome_not_found|chrome not found|failed to install chrome-headless-shell/i.test(
          tail
        )
      )
        reject(
          Error(
            "Couldn’t prepare the export renderer. Check your connection and disk space, then retry."
          )
        )
      else if (code !== 0)
        reject(
          Error(
            tail
              .split("\n")
              .filter((s) => s.trim() && !s.startsWith("@"))
              .slice(-3)
              .join(" ")
              .slice(-260) || "Couldn’t render this video."
          )
        )
      else resolve()
    })
  }).then(async () => {
    const check = await probe(tmp)
    if (
      !check.width ||
      !check.duration ||
      Math.abs(check.duration - record.video.duration) > 0.5 ||
      check.width !== record.video.width ||
      check.height !== record.video.height
    )
      throw Error(
        "Export verification failed. Check the cut size and duration."
      )
    if (!check.hasAudio && (await expectsAudio(record)))
      throw Error("The export is missing audio. Check your sound tracks.")
    if (stopped || key !== (await now()))
      throw Error("The export stopped or the cut changed. Export again.")
  })
  return {
    done,
    stop() {
      stopped = true
      try {
        process.kill(-child.pid, "SIGTERM")
      } catch {}
    },
  }
}
function edits(handle, getLibrary, jobs, testing) {
  // Avoid launching a decoder per clip when opening a long edit.
  let waveQueue = Promise.resolve()
  handle(
    "peaks",
    (id, media) => {
      const record = getLibrary().records.get(id)
      const result = waveQueue.then(() =>
        require("./processing.cjs").peaks(record, media)
      )
      waveQueue = result.catch(() => {})
      return result
    },
    true
  )
  handle("subtitles", async (id, track, format) => {
    const record = getLibrary().records.get(id)
    if (!["srt", "vtt"].includes(format)) throw Error("Invalid format")
    const { clips } = await timeline(record)
    const text = require("./timeline.cjs").subtitles(clips, track, format)
    const name = record.video.title.replace(/[/\\:]/g, "-") + "." + format
    const path = testing
      ? join(app.getPath("userData"), "captions." + format)
      : (
          await dialog.showSaveDialog({
            title: "Export subtitles",
            defaultPath: join(app.getPath("videos"), name),
            filters: [{ name: "Subtitles", extensions: [format] }],
          })
        ).filePath
    if (!path) return false
    if (
      !path.toLowerCase().endsWith("." + format) ||
      path.startsWith(record.dir + "/")
    )
      throw Error("Choose a subtitle destination outside the video folder.")
    await atomic(path, text)
    return true
  })
  handle(
    "processClip",
    async (id, change) => {
      if (jobs.has(id) || !slow(change))
        throw Error("Wait until the video is idle.")
      const controller = new AbortController()
      const state = { processing: true, activity: "Processing clip…" }
      const notify = (patch) => progress(id, patch)
      jobs.set(id, { state, process: { stop: () => controller.abort() } })
      notify(state)
      try {
        const result = await timeline(
          getLibrary().records.get(id),
          change,
          controller.signal
        )
        notify({ released: true, preview: result.preview, processed: true })
        return result
      } catch (e) {
        notify({ released: true, processingError: e.message })
        throw e
      } finally {
        jobs.delete(id)
      }
    },
    true
  )
  handle("timeline", (id, change) => {
    if (change && slow(change)) throw Error("Use clip processing.")
    if (change && jobs.has(id)) throw Error("Wait until the video is idle.")
    return timeline(getLibrary().records.get(id), change)
  })
  const now = (record) => identify(record.dir, app.getVersion())
  const store = renders(join(app.getPath("userData"), "exports", "renders"))
  void store.sweep().catch(() => {})
  const receipt = async (id) =>
    join(
      await directory(join(app.getPath("userData"), "exports")),
      hash(getLibrary().root + id) + ".json"
    )
  async function lastExport(id) {
    const record = getLibrary().records.get(id)
    if (!record) return null
    const last = await fs
      .readFile(await receipt(id), "utf8")
      .then(JSON.parse)
      .catch(() => null)
    if (!last || !(await fs.lstat(last.path).catch(() => null))?.isFile())
      return null
    const { version } = await now(record).catch(() => ({}))
    const current =
      last.key === version &&
      last.modified === (await fs.stat(last.path)).mtimeMs
    return { current, path: last.path, key: last.key }
  }
  // The finished video of exactly this cut, if there is one, or of the version
  // someone asks for. Never another one.
  async function rendered(id, wanted) {
    const record = getLibrary().records.get(id)
    if (!record) return null
    const key = wanted ?? (await now(record).catch(() => ({}))).key
    const path = key && (await store.find(key).catch(() => null))
    return path ? { key, path } : null
  }
  handle("lastExport", async (id, action) => {
    const last = await lastExport(id)
    if (!last) return null
    if (!testing && action === "reveal") shell.showItemInFolder(last.path)
    if (!testing && action === "play") await shell.openPath(last.path)
    return {
      current: last.current,
      name: basename(last.path),
    }
  })
  const previews = smallMovies({
    folder: join(app.getPath("userData"), "exports", "previews"),
    getLibrary,
    jobs,
    now,
    render,
    finished: (key) => store.find(key).catch(() => null),
  })
  app.on("will-quit", previews.stopAll)
  let rendering = Promise.resolve()
  const destinations = new Set()
  handle("export", async (id) => {
    if (jobs.has(id)) throw Error("This video is busy.")
    const record = getLibrary().records.get(id)
    const destination = testing
      ? join(
          app.getPath("userData"),
          destinations.size ? id + ".mp4" : "export.mp4"
        )
      : (
          await dialog.showSaveDialog({
            title: "Export video",
            defaultPath: join(
              app.getPath("videos"),
              record.video.title.replace(/[/\\:]/g, "-") + ".mp4"
            ),
            filters: [{ name: "MP4 video", extensions: ["mp4"] }],
          })
        ).filePath
    if (!destination) return false
    return exportTo(id, destination)
  })
  // Without a destination the video is only made ready for a phone.
  async function exportTo(id, destination) {
    if (jobs.has(id)) throw Error("This video is busy.")
    const record = getLibrary().records.get(id)
    if (
      destination !== undefined &&
      (!/\.mp4$/i.test(destination) ||
        destination.startsWith(record.dir + "/assets/") ||
        destination.startsWith(record.dir + "/Versions/"))
    )
      throw Error("Choose an MP4 destination outside the media folder.")
    const { key, version, missing } = await now(record)
    complete({ missing })
    if (destination && destinations.has(destination))
      throw Error("That destination is already queued.")
    const job = { state: { exporting: true, percent: 0, waiting: true } }
    // Two renderers at once would only slow each other down.
    previews.stopAll()
    if (destination) destinations.add(destination)
    function notify(patch) {
      // The renderer can still report something after it was told to stop.
      if (job.cancelled && !patch.exportError) return
      const state = { ...job.state, ...patch }
      job.state = state
      progress(id, state)
    }
    jobs.set(id, job)
    notify({})
    function release() {
      if (jobs.get(id) === job) {
        jobs.delete(id)
        destinations.delete(destination)
      }
    }
    const cancel = () => {
      job.cancelled = true
      release()
      notify({
        waiting: false,
        exporting: false,
        exportError: "Export cancelled",
      })
    }
    job.process = { stop: cancel }
    const same = async () => (await now(record)).key
    rendering = rendering.then(async () => {
      if (job.cancelled) return
      notify({ waiting: false })
      try {
        if (key !== (await same()))
          throw Error("The cut changed. Export again.")
        if (job.cancelled) return
        let file = await store.find(key)
        if (!file) {
          const tmp = await store.temporary()
          try {
            const work = render(record, tmp, notify, key, same)
            job.process = {
              stop() {
                work.stop()
                cancel()
              },
            }
            const started = Date.now()
            await work.done
            if (job.cancelled) return
            void note("render", {
              total: Date.now() - started,
              seconds: record.video.duration,
            })
            file = await store.keep(key, tmp)
          } finally {
            await fs.rm(tmp, { force: true })
          }
        }
        // The file someone chose is only touched once the new one is ready.
        if (job.cancelled) return
        if (destination) {
          await publish(file, destination)
          await atomic(await receipt(id), {
            key: version,
            path: destination,
            modified: (await fs.stat(destination)).mtimeMs,
          })
        }
        notify(
          destination
            ? { exporting: false, exported: destination }
            : { exporting: false, ready: true, released: true }
        )
        await store.sweep().catch(() => {})
      } catch (e) {
        if (!job.cancelled) notify({ exporting: false, exportError: e.message })
      } finally {
        release()
      }
    })
    return true
  }
  return { exportTo, lastExport, rendered, previews }
}
module.exports = { edits, workers, slow }
