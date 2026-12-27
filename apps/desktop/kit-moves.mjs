// Runs the code in a look's moves.md and saves a strip of frames, to see that
// it works and moves as its rules say. Give the names of looks, or none for all.
//   node kit-moves.mjs Blueprint --to /tmp/strips
import { execFile } from "node:child_process"
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { availableParallelism, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { promisify } from "node:util"
import sharp from "sharp"

const require = createRequire(import.meta.url)
const { looks } = require("./looks.cjs")
const run = promisify(execFile)
const kit = join(import.meta.dirname, "kit")
const cli = join(
  import.meta.dirname,
  "node_modules/hyperframes/bin/hyperframes.mjs"
)
const times = [0, 0.25, 0.5, 0.9, 1.4, 2, 2.7, 3.9]

// The page an agent would put the code in: one 4 second clip.
function page(code) {
  const solid = code.includes("scene3d(")
  const [markup, script] = code.split(/<script[^>]*>|<\/script>/)
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
body { margin: 0 } #root { position: relative; width: 1920px; height: 1080px; overflow: hidden }
.clip { position: absolute; inset: 0; overflow: hidden }</style></head><body>
<div id="root" data-composition-id="root" data-width="1920" data-height="1080" data-start="0" data-duration="4">
<section class="clip" id="part" data-start="0" data-duration="4" data-track-index="0">${markup}</section></div>
<script src="edit/lib/anime.umd.min.js"></script><script src="edit/lib/motion.js"></script>
<script>const { createTimeline, stagger, svg, steps, utils, eases } = anime
const tl = createTimeline({ autoplay: false, defaults: { ease: "outExpo", duration: 800 } })
const at = 0
${solid ? "" : script}
if (!tl.duration) tl.add({ duration: 4000 })
window.__timelines = { root: motion(tl) }</script>
${
  solid
    ? `<script type="importmap">{"imports":{"three":"./edit/lib/three.module.js","three/addons/postprocessing/Pass.js":"./edit/lib/three.pass.js","spark":"./edit/lib/spark.module.min.js"}}</script>
<script type="module">import { scene3d } from "./edit/lib/scene3d.js"
${script}</script>`
    : ""
}</body></html>`
}

const args = process.argv.slice(2)
const flag = args.indexOf("--to")
const folder = resolve(flag < 0 ? "." : args.splice(flag, 2)[1])
await mkdir(folder, { recursive: true })
const temp = await mkdtemp(join(tmpdir(), "moves-"))
const jobs = (await looks()).filter(
  ({ name, moves }) => moves?.code && (!args.length || args.includes(name))
)
async function strip({ name, moves }) {
  const dir = join(temp, name)
  await cp(join(kit, "lib"), join(dir, "edit/lib"), { recursive: true })
  await writeFile(join(dir, "index.html"), page(moves.code))
  await run(process.execPath, [cli, "render", dir, "-o", dir + ".mp4"], {
    env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" },
    timeout: 180000,
    maxBuffer: 64 * 1024 * 1024,
  })
  const frames = await Promise.all(
    times.map(async (time, i) => {
      const file = `${dir}-${i}.png`
      const cut = ["-ss", String(time), "-i", dir + ".mp4", "-frames:v", "1"]
      await run("ffmpeg", ["-v", "error", "-y", ...cut, file])
      return {
        input: await sharp(file).resize(640, 360).toBuffer(),
        left: (i % 4) * 648,
        top: Math.floor(i / 4) * 368,
      }
    })
  )
  const create = { width: 2584, height: 728, channels: 3, background: "#888" }
  await sharp({ create })
    .composite(frames)
    .png()
    .toFile(join(folder, name + ".png"))
  console.log(name)
}
try {
  const lane = async () => {
    for (let job; (job = jobs.shift());)
      await strip(job).catch((error) => {
        console.error(`${job.name}: ${error.stderr || error.message}`)
        process.exitCode = 1
      })
  }
  await Promise.all(
    Array.from(
      { length: Math.max(1, Math.floor(availableParallelism() / 4)) },
      lane
    )
  )
} finally {
  await rm(temp, { recursive: true, force: true })
}
