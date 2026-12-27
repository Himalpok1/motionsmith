// Writes kit/STYLES.md, the list agents choose from when they plan which look,
// shot, effect or format suits each part of a video. Run it after adding or
// renaming one.
import { writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { join } from "node:path"

const require = createRequire(import.meta.url)
const { looks } = require("./looks.cjs")
const { shots } = require("./shots.cjs")
const { effects } = require("./effects.cjs")
const { formats } = require("./formats.cjs")

// What it is for comes first, because agents often cut off the end of a line.
const sentence = (text) => text[0].toUpperCase() + text.slice(1) + "."
const line = (s) =>
  `- ${s.name}: ${s.best ? sentence(s.best) + " " : ""}${s.summary}.`
function grouped(list) {
  const groups = [...new Set(list.map((s) => s.group || ""))]
  return groups
    .map((group) =>
      [
        ...(group && groups.length > 1 ? [`### ${group}`, ""] : []),
        ...list.filter((s) => (s.group || "") === group).map(line),
      ].join("\n")
    )
    .join("\n\n")
}
export async function catalogue() {
  return `# Every style in the kit

Written by \`kit-styles.mjs\`. Use the names exactly as they are here.

## Looks

How a part is drawn, lit and moves. Read \`KIT/looks/NAME/look.md\` and \`example.html\` before you use one.

${grouped(await looks())}

## Shots

Finished scenes that take your words. Add them with \`shots add NAME\`.

${grouped(shots())}

## Effects

Graphics that react to a person in the user's footage. Add them with \`effects add NAME\`.

${grouped(effects())}

## Formats

Recipes for a whole video. One part of a video can borrow the way a format does its job. The recipe is in \`KIT/formats/NAME/format.md\`.

${grouped(formats())}
`
}
if (process.argv[1] === import.meta.filename) {
  await writeFile(join(import.meta.dirname, "kit/STYLES.md"), await catalogue())
  console.log("Wrote kit/STYLES.md.")
}
