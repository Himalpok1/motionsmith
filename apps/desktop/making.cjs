// Something to see and hear while a storyboard becomes a video. The narration
// and the times are there before any agent starts, and every scene gets a real
// picture as soon as its page can draw it.
const { BrowserWindow, ipcMain } = require("electron")
const fs = require("node:fs/promises")
const { join } = require("node:path")

const shows = new Map()
const sleep = (ms) => new Promise((next) => setTimeout(next, ms))
const pause = 3000
// Agents save a page many times. Each picture is worth a little work, not more.
const rest = 20000
const longest = 720

const json = (path) =>
  fs
    .readFile(path, "utf8")
    .then(JSON.parse)
    .catch(() => null)

// Clips on the stage that can be seen, as [start, end].
function clips(html) {
  const found = []
  for (const [tag, name] of html.matchAll(/<([a-z][\w-]*)\b[^>]*>/gi)) {
    if (/^(?:audio|script|style)$/i.test(name)) continue
    if (/\sdata-composition-id=/.test(tag)) continue
    const [start, duration] = ["start", "duration"].map((key) =>
      Number(tag.match(`\\sdata-${key}=["']([\\d.]+)["']`)?.[1] ?? NaN)
    )
    if (start >= 0 && duration > 0) found.push([start, start + duration])
  }
  return found
}
// A little after the middle, a scene has arrived and hasn't left yet.
const momentOf = ({ start, duration }) => start + duration * 0.62
const covers = (all, time) => all.some(([a, b]) => a <= time && time < b)

// A few pixels are enough to tell two pictures apart.
const sample = (image) => image.resize({ width: 24, height: 24 }).toBitmap()
// A page whose script isn't finished yet often draws one flat colour.
function flat(pixels) {
  for (const channel of [0, 1, 2]) {
    let low = 255
    let high = 0
    for (let i = channel; i < pixels.length; i += 4) {
      low = Math.min(low, pixels[i])
      high = Math.max(high, pixels[i])
    }
    if (high - low > 10) return false
  }
  return true
}
function alike(a, b, most) {
  if (!a || !b || a.length !== b.length) return false
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length < most
}

// Opens a page once, out of sight, and takes a picture at each time.
async function capture(id, folder, { width, height }, times, { signal, each }) {
  const scale = Math.min(1, longest / Math.max(width, height))
  const frame = new BrowserWindow({
    show: false,
    frame: false,
    focusable: false,
    skipTaskbar: true,
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      offscreen: true,
    },
  })
  const page = frame.webContents
  page.setAudioMuted(true)
  page.setWindowOpenHandler(() => ({ action: "deny" }))
  page.on("will-navigate", (e) => e.preventDefault())
  const close = () => !frame.isDestroyed() && frame.destroy()
  // A page that hangs never answers, so closing it alone wouldn't end the wait.
  let limit
  const ended = new Promise((_, stop) => {
    // A 3D scene can take twenty seconds to open, and little after that.
    limit = setTimeout(
      () => stop(Error("Too slow")),
      60000 + times.length * 3000
    )
    signal.addEventListener("abort", () => stop(Error("Stopped")), {
      once: true,
    })
  })
  const work = async () => {
    await frame.loadURL(`chop://${id}/${folder}player.html`)
    await page.executeJavaScript(`(async () => {
      const p = document.querySelector("hyperframes-player")
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
      for (let n=0;n<400 && !(p.duration>0);n++) await wait(50)
      if (!(p.duration>0)) throw Error("Unavailable cut")
      p.pause()
      p.seek(${Number(times[0])})
      await wait(700)
    })()`)
    let before
    for (const time of times) {
      await page.executeJavaScript(
        `void document.querySelector("hyperframes-player").seek(${Number(time)})`
      )
      // A 3D scene is drawn some time after the page answers. Until then the
      // window still holds the scene before it, so wait for a new picture that
      // has stopped changing. Two scenes may also really look the same.
      let image, pixels
      for (let tries = 0; tries < 14; tries++) {
        await sleep(300)
        if (signal.aborted) return
        const next = await page.capturePage()
        if (next.isEmpty()) continue
        const now = sample(next)
        const still = alike(now, pixels, 0.5)
        image = next
        pixels = now
        if (still && !alike(now, before, 4)) break
      }
      if (!image) continue
      before = pixels
      if (!flat(pixels)) each(time, image)
    }
  }
  const working = work()
  working.catch(() => {})
  try {
    await Promise.race([working, ended])
  } finally {
    clearTimeout(limit)
    close()
  }
}
// One page at a time, also when several videos are being made.
let turn = Promise.resolve()
function queued(task) {
  const result = turn.then(task)
  turn = result.catch(() => {})
  return result
}

function tell(id) {
  const state = shows.get(id) ?? null
  for (const w of BrowserWindow.getAllWindows())
    if (!w.isDestroyed()) w.webContents.send("chop:making", id, state)
}

// Pictures that several scenes share, such as characters.
async function artwork(id, dir) {
  const folder = join(dir, "edit/shared")
  const names = await fs.readdir(folder).catch(() => [])
  const found = []
  for (const name of names.sort()) {
    if (name.startsWith(".") || !/\.(?:svg|png|jpe?g|webp)$/i.test(name))
      continue
    const info = await fs.lstat(join(folder, name)).catch(() => null)
    if (!info?.isFile() || !info.size) continue
    found.push({
      name: name.replace(/\.\w+$/, "").replace(/[-_]+/g, " "),
      src: `chop://${id}/edit/shared/${encodeURIComponent(name)}?v=${Math.round(info.mtimeMs)}`,
    })
    if (found.length === 8) break
  }
  return found
}

// The video's own page and the page of every part, with what each one shows.
async function pages(dir, plan) {
  const parts = await json(join(dir, "edit/parts/parts.json"))
  const folders = [
    "",
    ...(parts?.parts ?? [])
      .filter((p) => Number.isInteger(p.n))
      .map((p) => `edit/parts/${p.n}/`),
  ]
  const found = []
  for (const folder of folders) {
    const path = join(dir, folder, "index.html")
    const info = await fs.stat(path).catch(() => null)
    if (!info?.isFile() || info.size > 8 * 1024 * 1024) continue
    const seen = clips(await fs.readFile(path, "utf8").catch(() => ""))
    found.push({
      folder,
      time: info.mtimeMs,
      scenes: plan.scenes.filter((s) => covers(seen, momentOf(s))),
    })
  }
  return found
}

// Follows one turn that builds an approved storyboard. Call what it returns
// when the turn is over.
function follow(id, dir) {
  const stopped = new AbortController()
  const { signal } = stopped
  const taken = new Map()
  const tried = new Map()
  let shown = ""
  const mine = {}
  function show(plan, art) {
    const state = {
      width: plan.width,
      height: plan.height,
      duration: plan.duration,
      art,
      scenes: plan.scenes.map((s) => ({
        id: s.id,
        start: s.start,
        duration: s.duration,
        say: s.say ?? "",
        show: s.show ?? "",
        look: s.look ?? "",
        words: s.words ?? [],
        ...(s.voice && {
          voice: {
            src: `chop://${id}/${s.voice.src}`,
            start: s.voice.start,
            duration: s.voice.duration,
          },
        }),
        ...(taken.has(s.id) && { frame: taken.get(s.id).src }),
      })),
    }
    const text = JSON.stringify(state)
    if (text === shown) return
    shown = text
    shows.set(id, state)
    mine.state = state
    tell(id)
  }
  async function look() {
    const file = join(dir, "edit/voiceover.json")
    const plan = await json(file)
    // Pages from before the recording show an earlier version of the video.
    const since = (await fs.stat(file).catch(() => null))?.mtimeMs ?? Infinity
    if (!plan?.scenes?.length || !(plan.width > 0) || !(plan.height > 0)) return
    const art = await artwork(id, dir)
    if (signal.aborted) return
    show(plan, art)
    const all = await pages(dir, plan)
    for (const page of all) {
      // Wait until the agent has stopped writing.
      if (page.time < since || Date.now() - page.time < 1500) continue
      const last = tried.get(page.folder)
      if (last && (last.time === page.time || Date.now() - last.at < rest))
        continue
      const scenes = page.scenes.filter(
        (s) => !all.some((o) => o.time > page.time && o.scenes.includes(s))
      )
      if (!scenes.length) continue
      await queued(() =>
        signal.aborted
          ? undefined
          : capture(id, page.folder, plan, scenes.map(momentOf), {
              signal,
              each(time, image) {
                const scene = scenes.find((s) => momentOf(s) === time)
                taken.set(scene.id, {
                  src:
                    "data:image/jpeg;base64," +
                    image.toJPEG(82).toString("base64"),
                })
                show(plan, art)
              },
            })
      ).catch(() => {})
      tried.set(page.folder, { time: page.time, at: Date.now() })
      if (signal.aborted) return
    }
  }
  void (async () => {
    while (!signal.aborted) {
      await look().catch(() => {})
      await sleep(pause)
    }
  })()
  return () => {
    if (signal.aborted) return
    stopped.abort()
    // The next turn may have started already.
    if (mine.state && shows.get(id) === mine.state) {
      shows.delete(id)
      tell(id)
    }
  }
}

function registerMaking() {
  ipcMain.handle("chop:making", (event, id) =>
    event.senderFrame === event.sender.mainFrame
      ? (shows.get(id) ?? null)
      : null
  )
}
module.exports = { clips, follow, registerMaking }
