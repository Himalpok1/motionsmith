// The studio kit ships with the app: a playbook, looks, recipes, sounds and
// libraries. Agents read it in place and copy what a cut needs into edit/.
const { join } = require("node:path")
const kit = join(__dirname, "kit")

const studio = `A studio kit is available at ${kit}/ (read only). For motion graphics, titles, animated text, charts, 3D or any new graphic video, read ${kit}/PLAYBOOK.md before you start. It covers planning, the animation library, and how to check your work. It also has 30 ready-made shots, such as titles, charts, steps, phone screens, transitions and end cards, added with one command and described there. To make a video about a website, save its real screenshots, colours and words with \`site capture ADDRESS\`. To cut clips or photos to a song, use \`beats cut\`. Both are described there. If the user wants a script, a storyboard, a voiceover or a narrator, or a new video made from graphics is longer than 60 seconds, first write edit/storyboard.json as section 1 of the playbook describes, then stop so they can approve it in the app. For edits to the user's own footage, such as cleaning up, cutting or captioning a recording of any length, read ${kit}/FOOTAGE.md and make the edit right away, without a storyboard unless they ask for one. Ready-made effects that follow the person in footage are added with one command, described there. Copy any kit file a cut uses into that video's edit/ folder, because a cut can't reference files outside its video. Skip the kit for questions and small text changes.`

module.exports = { kit, studio }
