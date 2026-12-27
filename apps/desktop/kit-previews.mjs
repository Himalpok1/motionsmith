// Renders the previews in the gallery, so the picture in the app is always what
// a look, shot or effect really does. Run it after changing one, with its name, or
// with no names for everything. Looks and shots render their own example. Effects are
// added to a clip of the clay presenter in art/presenter.
import { execFile } from "node:child_process"
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { availableParallelism, tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import sharp from "sharp"

const require = createRequire(import.meta.url)
const { add, catalogue } = require("./effects.cjs")
const shots = require("./shots.cjs")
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

const only = process.argv.slice(2)
const jobs = [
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
