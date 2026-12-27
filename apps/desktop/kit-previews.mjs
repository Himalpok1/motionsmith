// Renders the previews in the gallery, so the picture in the app is always what
// a format, look, shot or effect really does. Run it after changing one, with its name, or
// with no names for everything. Looks and shots render their own example. Effects are
// added to a clip of the clay presenter in art/presenter. Formats make a short
// video from art/formats with the same tools an agent uses.
import { execFile } from "node:child_process"
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises"
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { availableParallelism, tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import sharp from "sharp"

const require = createRequire(import.meta.url)
const { add, catalogue } = require("./effects.cjs")
const shots = require("./shots.cjs")
const beats = require("./beats.cjs")
const run = promisify(execFile)
const kit = join(import.meta.dirname, "kit")
const cli = join(
  import.meta.dirname,
  "node_modules/hyperframes/bin/hyperframes.mjs"
)
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" }
if (existsSync(chrome)) env.HYPERFRAMES_BROWSER_PATH ??= chrome
const temp = await mkdtemp(join(tmpdir(), "previews-"))
const render = (dir, file) =>
  run(process.execPath, [cli, "render", dir, "-o", file], {
    env,
    timeout: 180000,
    maxBuffer: 64 * 1024 * 1024,
  })
const ffmpeg = (...args) => run("ffmpeg", ["-v", "error", "-y", ...args])

async function publish(video, folder, still) {
  await mkdir(folder, { recursive: true })
  const options =
    "-an -vf scale=640:-2 -c:v libx264 -crf 27 -preset slow -pix_fmt yuv420p -movflags +faststart"
  await ffmpeg("-i", video, ...options.split(" "), join(folder, "preview.mp4"))
  const png = video + ".png"
  await ffmpeg("-ss", String(still), "-i", video, "-frames:v", "1", png)
  await sharp(png)
    .resize(640)
    .webp({ quality: 82 })
    .toFile(join(folder, "preview.webp"))
}
async function look(name) {
  const dir = join(temp, name)
  await mkdir(dir)
  await cp(join(kit, "looks", name, "example.html"), join(dir, "index.html"))
  await cp(join(kit, "lib"), join(dir, "edit/lib"), { recursive: true })
  await render(dir, dir + ".mp4")
  await publish(dir + ".mp4", join(kit, "looks", name), 2.4)
}
let presenter
async function film() {
  const dir = join(temp, "presenter")
  await cp(join(import.meta.dirname, "art/presenter"), dir, { recursive: true })
  await cp(join(kit, "lib"), join(dir, "edit/lib"), { recursive: true })
  await render(dir, dir + ".mp4")
  // Find the presenter once and share the result with every effect.
  const ready = join(temp, "ready")
  await stage(ready, dir + ".mp4", 6)
  await add(ready, { name: "NameTag", at: 0, duration: 6, text: "x" })
  return { clip: dir + ".mp4", cutouts: join(ready, "edit/fx") }
}
async function stage(dir, clip, total) {
  await mkdir(join(dir, "assets"), { recursive: true })
  await cp(clip, join(dir, "assets/clip.mp4"))
  await writeFile(
    join(dir, "index.html"),
    `<!doctype html>
<html><head><meta charset="utf-8"><style>body { margin: 0 } #root { position: relative; width: 1920px; height: 1080px; overflow: hidden }</style></head>
<body><div id="root" data-composition-id="root" data-width="1920" data-height="1080" data-start="0" data-duration="${total}">
<video id="take" class="clip" src="assets/clip.mp4" data-start="0" data-duration="${total}" data-track-index="0" muted playsinline style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover"></video>
</div></body></html>`
  )
}
async function effect({ name, duration, example }) {
  const { clip, cutouts } = await (presenter ??= film())
  const dir = join(temp, name)
  await stage(dir, clip, duration + 0.8)
  await cp(cutouts, join(dir, "edit/fx"), { recursive: true })
  await add(dir, {
    name,
    at: 0.4,
    duration,
    text: example,
    title: name === "TickList" ? "Before you post" : undefined,
    sound: false,
  })
  await render(dir, dir + ".mp4")
  await publish(dir + ".mp4", join(kit, "effects", name), 0.4 + duration * 0.62)
}

async function shot({ name, duration, example, transition, ...rest }) {
  const dir = join(temp, name)
  await mkdir(dir)
  await writeFile(
    join(dir, "index.html"),
    `<!doctype html>
<html><head><meta charset="utf-8"><style>body { margin: 0 }</style></head>
<body><div id="root" data-composition-id="root" data-width="1920" data-height="1080" data-start="0" data-duration="0">
</div></body></html>`
  )
  const place = (options) => shots.add(dir, { sound: false, ...options })
  if (transition) {
    // Show it doing its job, between two shots.
    const still = { name: "TitleSlam", duration: 1.4 }
    await place({ ...still, text: "Before", background: "#e8edf2" })
    await place({ ...still, text: "After", background: "#cfe8dc" })
    await place({ name, at: 0.9, accent: rest.accent, ink: rest.ink })
  } else
    await place({
      name,
      duration: duration + 0.6,
      text: example,
      title: headings[name],
    })
  await render(dir, dir + ".mp4")
  await publish(
    dir + ".mp4",
    join(kit, "shots", name),
    transition ? 1.16 : duration * 0.86
  )
}
const headings = {
  BarRise: "Visits this week",
  LineClimb: "Orders per month",
  DonutShare: "What people post",
  RankBoard: "Most liked cities",
  MilestoneLine: "How we got here",
  StepPath: "Four steps to done",
  LayerLift: "What is inside",
}

// Formats: a short video of each kind. The product, the page and the song are
// made up here.
const art = join(import.meta.dirname, "art")
const formats = {
  async ProductPromo(dir) {
    await cp(join(art, "formats/ProductPromo.html"), join(dir, "index.html"))
    await run(env.HYPERFRAMES_BROWSER_PATH, [
      "--headless",
      "--disable-gpu",
      "--hide-scrollbars",
      "--window-size=1440,2600",
      "--force-device-scale-factor=2",
      "--screenshot=" + join(dir, "assets/page.png"),
      "file://" + join(art, "formats/site.html"),
    ])
    const colors = { background: "#f6f4ec", ink: "#17301f", accent: "#1f7a45" }
    const place = (options) =>
      shots.add(dir, { sound: false, ...colors, ...options })
    await place({
      name: "TitleSlam",
      text: "Another|dead plant?",
      at: 0,
      duration: 1.7,
    })
    await place({
      name: "BrowserScroll",
      text: "assets/page.png|fernly.example|Meet Fernly",
      at: 1.7,
      duration: 3.7,
    })
    await place({
      name: "EndCard",
      text: "Fernly|Plants that stay alive|fernly.example",
      at: 7.6,
      duration: 2.4,
    })
    return 6.9
  },
  async Explainer(dir) {
    await cp(join(art, "formats/Explainer.html"), join(dir, "index.html"))
    return 3.4
  },
  async TalkingBroll(dir) {
    const { clip, cutouts } = await (presenter ??= film())
    await stage(dir, clip, 6)
    await cp(cutouts, join(dir, "edit/fx"), { recursive: true })
    await shots.add(dir, {
      name: "BigCount",
      text: "84%|watch with the sound off",
      at: 1.2,
      duration: 1.9,
      sound: false,
    })
    await add(dir, {
      name: "TickList",
      text: "Write the hook\nFilm one take\nAdd captions",
      title: "Before you post",
      at: 3.4,
      duration: 2.6,
      sound: false,
    })
    return 5.2
  },
  async BeatCut(dir) {
    const { clip } = await (presenter ??= film())
    await stage(dir, clip, 0)
    // Only the song and the pictures belong here.
    await writeFile(
      join(dir, "index.html"),
      (await readFile(join(dir, "index.html"), "utf8")).replace(
        /<video[^]*?<\/video>/,
        ""
      )
    )
    // A kick on every beat and a bass note that changes on every bar.
    await ffmpeg(
      "-f",
      "lavfi",
      "-i",
      "aevalsrc='0.9*sin(2*PI*55*mod(t,0.5))*exp(-mod(t,0.5)*16)+(0.05+0.3*between(t,4,12))*sin(2*PI*110*(1+0.25*mod(floor(t/2),3))*t)*exp(-mod(t,0.25)*5)':d=16:s=44100",
      join(dir, "assets/song.wav")
    )
    const pictures = ["meadow", "dusk"]
    for (const name of pictures)
      await cp(join(art, name + ".webp"), join(dir, `assets/${name}.webp`))
    for (const name of ["SoftClay", "PaperCut", "PointCloud", "GlassProduct"])
      await cp(
        join(kit, "looks", name, "preview.mp4"),
        join(dir, `assets/${name}.mp4`)
      )
    await beats.cut(dir, {
      song: "assets/song.wav",
      media: [
        "assets/meadow.webp",
        "assets/SoftClay.mp4",
        "assets/dusk.webp",
        "assets/clip.mp4",
        "assets/PaperCut.mp4",
        "assets/PointCloud.mp4",
        "assets/GlassProduct.mp4",
      ],
      length: 8,
      from: 2,
      pace: "steady",
    })
    return 2.4
  },
}
async function format(name) {
  const dir = join(temp, name)
  await mkdir(join(dir, "assets"), { recursive: true })
  await cp(join(kit, "lib"), join(dir, "edit/lib"), { recursive: true })
  const still = await formats[name](dir)
  await render(dir, dir + ".mp4")
  await publish(dir + ".mp4", join(kit, "formats", name), still)
}

const only = process.argv.slice(2)
const jobs = [
  ...Object.keys(formats).map((name) => [name, () => format(name)]),
  ...(await readdir(join(kit, "looks"))).map((name) => [
    name,
    () => look(name),
  ]),
  ...shots.catalogue.map((item) => [item.name, () => shot(item)]),
  ...catalogue.map((item) => [item.name, () => effect(item)]),
].filter(([name]) => !only.length || only.includes(name))
const worker = async () => {
  for (let job; (job = jobs.shift());) {
    try {
      await job[1]()
      console.log("Rendered " + job[0])
    } catch (error) {
      console.error("Failed " + job[0] + ": " + error.message.slice(0, 300))
      process.exitCode = 1
    }
  }
}
try {
  const workers = Math.max(
    1,
    Math.min(4, Math.floor(availableParallelism() / 4))
  )
  await Promise.all(Array.from({ length: workers }, worker))
} finally {
  await rm(temp, { recursive: true, force: true })
}
