// Copies the fonts HyperFrames embeds on export into the kit, so the preview
// draws the same letters. Run it again after updating HyperFrames.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const dist = join(import.meta.dirname, "node_modules/hyperframes/dist")
const out = join(import.meta.dirname, "kit/fonts")
const names = {
  "noto-sans-jp": "Noto Sans JP",
  "noto-sans-sc": "Noto Sans SC",
  "noto-sans-tc": "Noto Sans TC",
  "noto-sans-kr": "Noto Sans KR",
  "eb-garamond": "EB Garamond",
  "ibm-plex-mono": "IBM Plex Mono",
  "jetbrains-mono": "JetBrains Mono",
}
const title = (id) =>
  names[id] ??
  id.replace(/(^|-)(\w)/g, (_, dash, c) => (dash ? " " : "") + c.toUpperCase())
mkdirSync(out, { recursive: true })
const source = readdirSync(dist)
  .filter((name) => /^chunk-.*\.js$/.test(name))
  .map((name) => readFileSync(join(dist, name), "utf8"))
  .find((text) => text.includes("EMBEDDED_FONT_DATA = "))
if (!source) throw Error("HyperFrames no longer embeds its fonts this way.")
const faces = []
for (const [, id, weight, style, data] of source.matchAll(
  /"@fontsource\/([a-z0-9-]+):(\d+):(normal|italic)", "data:font\/woff2;base64,([A-Za-z0-9+/=]+)"/g
)) {
  const file = `${id}-${weight}${style === "italic" ? "-italic" : ""}.woff2`
  writeFileSync(join(out, file), Buffer.from(data, "base64"))
  faces.push({ family: title(id), weight: +weight, style, file })
}
writeFileSync(join(out, "fonts.json"), JSON.stringify(faces, null, 1) + "\n")
console.log("Copied " + faces.length + " fonts")
