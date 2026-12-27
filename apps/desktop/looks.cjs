// Looks that ship with the app. Each is a style the user can apply with #Name
// and a working example the agent can read in the studio kit.
const { promises: fs } = require("node:fs")
const { join } = require("node:path")
const { kit } = require("./studio.cjs")

const folder = join(kit, "looks")
const lookName = /^[A-Za-z][A-Za-z0-9]{1,40}$/

function parse(name, text) {
  const [head, ...body] = text.split(/\n\n/)
  const field = (key) =>
    head.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1].trim() || ""
  return {
    builtin: true,
    name,
    displayName: field("title") || name,
    summary: field("summary"),
    group: field("group"),
    best: field("best"),
    // A whole message to try the look with.
    example: field("try"),
    detail: body.join("\n\n").trim(),
  }
}
// moves.md has the rules an agent must not miss, one short line each, then code
// that moves that way. It is what `looks show NAME` prints.
function parseMoves(text) {
  const split = text.indexOf("\n\n")
  const all = (key) =>
    [...text.slice(0, split).matchAll(new RegExp(`^${key}: (.+)$`, "gm"))].map(
      (match) => match[1].trim()
    )
  const [never, check, bg, ink, accent, font] = [
    "never",
    "check",
    "bg",
    "ink",
    "accent",
    "font",
  ].map((key) => all(key)[0])
  const code = text.slice(split).trim()
  return { rules: all("do"), never, check, bg, ink, accent, font, code }
}
async function looks() {
  const names = (await fs.readdir(folder)).filter((name) => lookName.test(name))
  const read = (name, file) => fs.readFile(join(folder, name, file), "utf8")
  return Promise.all(
    names.sort().map(async (name) => ({
      ...parse(name, await read(name, "look.md")),
      moves: parseMoves(await read(name, "moves.md").catch(() => "\n\n")),
    }))
  )
}
async function findLook(name) {
  const all = await looks()
  const found = all.find(
    (look) => look.name.toLowerCase() === String(name).toLowerCase()
  )
  if (found) return found
  throw Error(
    `There is no look called ${name}. Choose from ${all.map((l) => l.name).join(", ")}.`
  )
}
async function palette(name) {
  const { bg, ink, accent, font } = (await findLook(name)).moves
  return { bg, ink, accent, font }
}
// Everything an agent needs to make a part move like this look. The rules come
// first and stay short, because agents often read only the start of a text.
async function show(name) {
  const { name: exact, displayName, moves } = await findLook(name)
  const from = join(folder, exact)
  // Without the import map the 3D code can't find Three.js.
  const setup = moves.code.includes("scene3d(")
    ? `Set "start" to the clip's data-start, in seconds. Copy scene3d.js, three.module.js,
three.core.js, three.pass.js and spark.module.min.js from ${kit}/lib
to edit/lib, and put this where the code has its own <script> tag:

<script type="importmap">{ "imports": {
  "three": "./edit/lib/three.module.js",
  "three/addons/postprocessing/Pass.js": "./edit/lib/three.pass.js",
  "spark": "./edit/lib/spark.module.min.js" } }</script>
<script type="module">
import { scene3d } from "./edit/lib/scene3d.js"`
    : `"at" is the clip's start in ms. Copy
anime.umd.min.js and motion.js from ${kit}/lib
to edit/lib, and wrap the scripts of all parts in this, once:

<script src="edit/lib/anime.umd.min.js"></script>
<script src="edit/lib/motion.js"></script>
<script>
const { createTimeline, stagger, svg, steps, utils, eases } = anime
const tl = createTimeline({ autoplay: false, defaults: { ease: "outExpo", duration: 800 } })
// the code of each part goes here
window.__timelines = { root: motion(tl) }
</script>

Keep the unit on every number in inset(), also "0%". Without it a wipe jumps.`
  return `${exact} (${displayName}): how it is made and moves
${moves.rules.map((rule, i) => `${i + 1}. ${rule}`).join("\n")}
Never: ${moves.never}
Make and move the subject itself this way, not only the things around it.
Check in your frames: ${moves.check}

Ready-made shots in this look: shots add NAME --look ${exact}
Colours: background ${moves.bg}, ink ${moves.ink}, accent ${moves.accent}. Font: ${moves.font}

Code that moves this way, for a 1920x1080 clip with the id "part". Give it your
own subject. ${setup}

${moves.code}

The whole look: ${from}/look.md
A finished example: ${from}/example.html`
}
const usage = `looks list
looks show NAME

"show" prints how a look moves, its colours and code that does it.`
async function command([action, ...names]) {
  if (action === "list")
    return (await looks())
      .map((look) => `${look.name}: ${look.moves.rules[0]}`)
      .join("\n")
  if (action !== "show" || !names.length) return usage
  return (await Promise.all(names.map(show))).join("\n\n---\n\n")
}
// Only the two preview files are served, never the rest of the kit.
function lookFile(pathname) {
  const [, name, file] = pathname.split("/")
  if (!lookName.test(name) || !/^preview\.(mp4|webp)$/.test(file || "")) return
  return join(folder, name, file)
}
// Export embeds these families by name, so the preview offers the same files.
// Browsers only load the ones a cut uses.
const faces = require("./kit/fonts/fonts.json")
const fontStyle =
  "<style>" +
  faces
    .map(
      ({ family, weight, style, file }) =>
        `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};src:url(chop://fonts/${file})}`
    )
    .join("") +
  "</style>"
function fontFile(pathname) {
  const file = pathname.slice(1)
  if (faces.some((face) => face.file === file)) return join(kit, "fonts", file)
}
module.exports = {
  looks,
  palette,
  show,
  command,
  lookFile,
  fontStyle,
  fontFile,
}
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
