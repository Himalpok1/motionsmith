// Formats that ship with the app. Each is a recipe for a whole video: what to
// ask for, how it is built up and which tools to use. Like a look, a format can
// be named with # in a message.
const { readFileSync } = require("node:fs")
const { join } = require("node:path")
const { kit } = require("./studio.cjs")

const folder = join(kit, "formats")
// In the order people see them.
const names = [
  "ProductPromo",
  "Explainer",
  "HypeReel",
  "TalkingBroll",
  "PodcastClip",
  "PhotoStory",
  "BeatCut",
  "DataStory",
  "ScreenDemo",
  "TopList",
]

function parse(name) {
  const text = readFileSync(join(folder, name, "format.md"), "utf8")
  const [head, ...body] = text.split(/\n\n/)
  const field = (key) =>
    head.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1].trim() || ""
  return {
    builtin: true,
    format: true,
    name,
    displayName: field("title"),
    summary: field("summary"),
    needs: field("needs"),
    // Words the message starts with. The user goes on typing after the space.
    start: field("start") + " ",
    ...(field("storyboard") && { storyboard: true }),
    detail: body
      .join("\n\n")
      .trim()
      .replaceAll("KIT/", kit + "/"),
  }
}
const formats = () => names.map(parse)
// Only the two preview files are served, never the rest of the kit.
function formatFile(pathname) {
  const [, name, file] = pathname.split("/")
  if (!names.includes(name) || !/^preview\.(mp4|webp)$/.test(file || "")) return
  return join(folder, name, file)
}
module.exports = { formats, formatFile }
