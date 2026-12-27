// The studio kit ships with the app: a playbook, looks, recipes, sounds and
// libraries. Agents read it in place and copy what a cut needs into edit/.
const { readdirSync } = require("node:fs")
const { join } = require("node:path")
const kit = join(__dirname, "kit")

// Agents tend to skim long files, so the names they can choose from are in the
// text they always get.
const folders = (name) =>
  readdirSync(join(kit, name), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .join(", ")
const names = `Looks: ${folders("looks")}.
Ready-made shots: ${folders("shots")}.
Effects for footage of a person: ${folders("effects")}.
Formats: ${folders("formats")}.`

const studio = `A studio kit is available at ${kit}/ (read only). For motion graphics, titles, animated text, charts, 3D or any new graphic video, read ${kit}/PLAYBOOK.md before you start. It covers planning, the animation library, and how to check your work. It also has 42 ready-made shots, such as titles, charts, steps, phone screens, transitions and end cards, added with one command and described there. To make a video about a website, save its real screenshots, colours and words with \`site capture ADDRESS\`. To cut clips or photos to a song, use \`beats cut\`. Both are described there. If the user wants a script, a storyboard, a voiceover or a narrator, or a new video made from graphics is longer than 60 seconds, first write edit/storyboard.json as section 1 of the playbook describes, then stop so they can approve it in the app. Plan a mix of looks, shots and effects, each where it suits what that part says, instead of one style for the whole video, unless the user named one look or asked for a single one. The playbook says when, and has a form to fill in for each part. Before you build a part in a look, run \`looks show NAME\` in the shell, or use the show_look tool, and read everything it prints: how that look moves, its colours and code that does it. Copying only its colours isn't enough. When you are done, tell the user which look each part has and why. For edits to the user's own footage, such as cleaning up, cutting or captioning a recording of any length, read ${kit}/FOOTAGE.md and make the edit right away, without a storyboard unless they ask for one. Ready-made effects that follow the person in footage are added with one command, described there. Copy any kit file a cut uses into that video's edit/ folder, because a cut can't reference files outside its video. Skip the kit for questions and small text changes.

Everything in the kit by name. ${kit}/STYLES.md says what each one is for:
${names}`

module.exports = { kit, studio }
