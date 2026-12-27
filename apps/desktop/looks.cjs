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
async function looks() {
  const names = (await fs.readdir(folder)).filter((name) => lookName.test(name))
  return Promise.all(
    names
      .sort()
      .map(async (name) =>
        parse(name, await fs.readFile(join(folder, name, "look.md"), "utf8"))
      )
  )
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
module.exports = { looks, lookFile, fontStyle, fontFile }
