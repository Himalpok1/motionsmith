// A small movie of the current cut for a paired iPhone. The live page asks a
// phone to draw every frame and fetch every sound by itself, which can take
// longer than the video. The Mac draws the same cut in a few seconds.
const { join } = require("node:path")
const fs = require("node:fs/promises")
const { execFile } = require("node:child_process")
const { promisify } = require("node:util")
const { hash } = require("./history.cjs")
const { renders } = require("./export-cache.cjs")

// Small enough for a phone's connection, with a full picture twice a second so
// that scrubbing finds any moment at once.
const shape = [
  "-vf",
  "scale='if(gt(iw,ih),-2,trunc(min(iw,540)/2)*2)':'if(gt(iw,ih),trunc(min(ih,540)/2)*2,-2)'",
  ..."-c:v libx264 -preset veryfast -crf 25 -maxrate 3M -bufsize 6M -pix_fmt yuv420p -g 15 -c:a aac -b:a 128k -movflags +faststart".split(
    " "
  ),
]
// Changes with the settings above, so older files are made again.
const recipe = "1"

function previews({ folder, getLibrary, jobs, now, render, finished }) {
  const store = renders(folder)
  // The one movie being made or waiting for each video.
  const works = new Map()
  const failed = new Map()
  let queue = Promise.resolve()
  void store.sweep().catch(() => {})

  async function make(work, record) {
    const same = async () => (await now(record)).key
    const whole = await finished(work.cut)
    const drawn = await store.temporary()
    const small = await store.temporary()
    try {
      if (!whole) {
        const drawing = render(
          record,
          drawn,
          ({ percent }) => {
            if (percent) work.percent = percent
          },
          work.cut,
          same,
          "draft"
        )
        work.end = drawing.stop
        if (work.stopped) drawing.stop()
        await drawing.done
      }
      if (work.stopped) return
      const controller = new AbortController()
      work.end = () => controller.abort()
      await promisify(execFile)(
        "ffmpeg",
        [
          ..."-nostdin -y -loglevel error -protocol_whitelist file,pipe -i".split(
            " "
          ),
          whole || drawn,
          ...shape,
          small,
        ],
        { signal: controller.signal, maxBuffer: 1024 * 1024 }
      )
      if (!work.stopped) await store.keep(work.key, small)
      await store.sweep(30).catch(() => {})
    } finally {
      await fs.rm(drawn, { force: true })
      await fs.rm(small, { force: true })
    }
  }
  function stop(id) {
    const work = works.get(id)
    if (!work) return
    work.stopped = true
    works.delete(id)
    work.end?.()
  }
  function start(id, cut, key, record) {
    const work = { cut, key, percent: 0, stopped: false }
    works.set(id, work)
    work.done = queue
      .then(() => (work.stopped ? undefined : make(work, record)))
      .catch((error) => {
        // An edit in the meantime is no failure. The phone asks again.
        if (!work.stopped) failed.set(id, { key, message: error.message })
      })
      .finally(() => {
        if (works.get(id) === work) works.delete(id)
      })
    queue = work.done
    return work
  }
  const exporting = () => [...jobs.values()].some((j) => j.state?.exporting)

  // Says where the movie of the current cut is, and starts it when needed.
  // Waits a little for it, so the phone doesn't have to keep asking.
  async function ask(id, patience = 0) {
    const record = getLibrary().records.get(id)
    if (!record) return { state: "none" }
    const { key: cut, version } = await now(record)
    const key = hash(cut + ":" + recipe)
    const ready = { state: "ready", key, revision: version }
    if (await store.find(key)) return ready
    if (failed.get(id)?.key === key) return { state: "failed" }
    // Someone waits for an export or for the agent. Those go first.
    if (jobs.has(id) || exporting()) return { state: "busy" }
    let work = works.get(id)
    if (work && work.key !== key) {
      stop(id)
      work = undefined
    }
    work ??= start(id, cut, key, record)
    if (patience) {
      let timer
      await Promise.race([
        work.done,
        new Promise((resolve) => (timer = setTimeout(resolve, patience))),
      ])
      clearTimeout(timer)
      if (await store.find(key)) return ready
      if (failed.get(id)?.key === key) return { state: "failed" }
    }
    return { state: "making", percent: work.percent }
  }
  const find = (key) => store.find(key)
  const stopAll = () => {
    for (const id of [...works.keys()]) stop(id)
  }
  return { ask, find, stop, stopAll }
}
module.exports = { previews }
