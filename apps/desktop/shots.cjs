// Ready-made scenes for motion graphics. The gallery lists them, and
// `shots add` puts one in a cut: it copies what the cut needs into edit/, adds
// one plain element to index.html and makes the video longer if needed.
const { promises: fs } = require("node:fs")
const { basename, join, resolve, sep } = require("node:path")
const { kit } = require("./studio.cjs")
const {
  open,
  save,
  cut,
  escape,
  round,
  partOf,
  outside,
} = require("./effects.cjs")

const folder = join(kit, "shots")
const catalogue = require("./kit/shots/shots.json")
const families = [
  ...new Set(require("./kit/fonts/fonts.json").map((face) => face.family)),
]
const engine = "edit/lib/shots.js"
const longest = 20

function find(name) {
  const key = String(name).replace(/^#/, "").toLowerCase()
  const shot = catalogue.find((s) => s.name.toLowerCase() === key)
  if (!shot)
    throw Error(
      `There is no shot called ${name}. Choose from: ${catalogue.map((s) => s.name).join(", ")}.`
    )
  return shot
}
// The same shape as a look, so a shot can be named with # in a message.
const shots = () =>
  catalogue.map((shot) => ({
    builtin: true,
    shot: true,
    name: shot.name,
    displayName: shot.title,
    summary: shot.summary,
    group: shot.group,
    words: shot.words,
    detail:
      `Use the ready-made ${shot.name} shot in the video. ${shot.summary}.\n` +
      `Words: ${shot.words}\n` +
      `Usual length: ${shot.duration}s. Place it with the add_shot tool, or run \`shots add ${shot.name}${shot.transition ? " --at SECONDS" : ' --text "…"'}\` in the video's folder (the program is on your PATH, or at ${kit}/bin/shots). Don't rebuild it by hand. Use the user's own words and facts. If the user gave none, write short ones for their subject and tell them.`,
  }))
// Only the two preview files are served, never the rest of the kit.
function shotFile(pathname) {
  const [, name, file] = pathname.split("/")
  if (
    !catalogue.some((s) => s.name === name) ||
    !/^preview\.(mp4|webp)$/.test(file || "")
  )
    return
  return join(folder, name, file)
}

const hex = /^#[0-9a-f]{6}$/i
const image = /\.(png|jpe?g|webp|avif|gif|svg)$/i
const isTransition = (attrs) =>
  !!catalogue.find((s) => s.name === attrs["data-shot"])?.transition

// Pictures have to be in the video's folder, or the export can't read them.
async function checkPictures(dir, lines) {
  const real = await fs.realpath(dir)
  for (const line of lines.filter((l) => image.test(l))) {
    const file = await fs.realpath(resolve(real, line)).catch(() => "")
    if (!file.startsWith(real + sep))
      throw Error(
        `Can’t find the picture ${line}. Copy it into this video's folder first and give its path, such as assets/photo.jpg.`
      )
  }
}

// The export looks here for the fonts to embed.
function fontStyle(html, font) {
  const old = html.match(
    /[ \t]*<style data-shots-fonts>[\s\S]*?<\/style>\n?/
  )?.[0]
  const used = new Set(["Inter", "IBM Plex Mono", font])
  for (const [, name] of old?.matchAll(/font-family: "([^"]+)"/g) ?? [])
    used.add(name)
  const block =
    "    <style data-shots-fonts>\n" +
    [...used]
      .map(
        (name, i) => `      .shot-font-${i + 1} { font-family: "${name}" }\n`
      )
      .join("") +
    "    </style>\n"
  if (old) return html.replace(old, () => block)
  const end = html.search(/[ \t]*<\/body>/i)
  const place = end < 0 ? html.length : end
  const line = /(^|\n)$/.test(html.slice(0, place)) ? "" : "\n"
  return html.slice(0, place) + line + block + html.slice(place)
}

async function add(
  dir,
  {
    name,
    at,
    duration,
    text,
    title,
    accent,
    background,
    ink,
    font,
    from,
    look,
    id,
    sound = true,
  }
) {
  const shot = find(name)
  // A look brings its colours and font. Values given beside it win.
  if (look) {
    const { bg, ...rest } = await require("./looks.cjs").palette(look)
    background ??= bg
    ink ??= background === bg ? rest.ink : undefined
    accent ??= rest.accent
    font ??= rest.font
  }
  if (from !== undefined && !Number.isFinite(from))
    throw Error("Give from as a plain number, such as 40.")
  const cutFile = await open(dir)
  const { stage, all, clips } = cutFile
  const part = partOf(stage)
  id = part.name(id)
  const old =
    (id && all.filter((el) => [id, id + "-sound"].includes(el.attrs.id))) || []
  const replaced = old.find((el) => el.attrs.id === id)
  if (replaced && !replaced.attrs["data-shot"])
    throw Error(`${id} is already used by something else in the video.`)
  const others = clips.filter((c) => !old.some((el) => el.node === c.node))
  const scenes = others.filter(
    (c) => c.attrs["data-shot"] && !isTransition(c.attrs)
  )

  const length = round(
    duration ??
      (Number(replaced?.attrs["data-duration"]) || undefined) ??
      shot.duration
  )
  if (!(length >= 0.5 && length <= longest))
    throw Error(`A shot lasts between 0.5 and ${longest} seconds.`)
  // Without a time, a shot follows everything that is already there.
  const start = round(
    at ??
      (replaced && Number(replaced.attrs["data-start"])) ??
      Math.max(
        part.from,
        ...others
          .filter((c) => c.tag !== "audio")
          .map((c) => c.start + c.length)
      )
  )
  if (shot.transition && at === undefined && !replaced)
    throw Error(
      `Give the start of ${shot.name}. Its middle hides the frame, so start it ${length / 2}s before the cut it covers.`
    )
  if (!(start >= 0 && start <= 3600)) throw Error("Choose a start from 0 up.")
  for (const color of [accent, background, ink])
    if (color && !hex.test(color))
      throw Error("Give colours as six hex digits, such as #e63322.")
  const family =
    font && families.find((f) => f.toLowerCase() === font.toLowerCase())
  if (font && !family)
    throw Error(`Choose one of these fonts: ${families.join(", ")}.`)
  const given = text !== undefined
  const lines = (
    given
      ? Array.isArray(text)
        ? text.flatMap((line) => String(line).split("\n"))
        : String(text).split(/\n|\s*\|\s*/)
      : replaced?.node.childNodes?.[0]?.value?.split("\n") || []
  )
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length && !shot.transition)
    throw Error(`${shot.name} needs words. ${shot.words}`)
  if (lines.length === 1 && /^2 to|^Two lines|^3 to/.test(shot.words))
    throw Error(`${shot.name} needs more than one line. ${shot.words}`)
  if (
    /Label: value/.test(shot.words) &&
    lines.some((line) => !/:\s*\D*\d[^:]*$/.test(line))
  )
    throw Error(
      `${shot.name} needs a number on every line, such as "${shot.example[0]}".`
    )
  await checkPictures(dir, lines)

  // Shots in one video share colours and a font unless told otherwise. Take
  // them from the shot this one replaces, or from the one before it.
  const model =
    replaced ??
    scenes
      .filter((c) => c.start <= start)
      .sort((a, b) => b.start - a.start)[0] ??
    scenes[0]
  const pick = (value, key, other) =>
    value || model?.attrs["data-" + key] || other
  const colors = {
    bg: pick(background, "bg", shot.bg),
    ink: pick(ink, "ink", shot.ink),
    accent: pick(accent, "accent", shot.accent),
  }
  // A new background needs readable words, even if only it was given.
  if (background && !ink) colors.ink = readable(background)
  const face = pick(family, "font", shot.font)

  const used = new Set(all.map((el) => el.attrs.id))
  let key = id
  for (let n = 1; !key; n++) {
    const next = part.name(
      shot.name.replace(/\B[A-Z]/g, (c) => "-" + c).toLowerCase() + "-" + n
    )
    if (!used.has(next)) key = next
  }
  if (!/^[a-z][\w-]{0,60}$/i.test(key))
    throw Error("Use a simple id, such as opening.")

  await fs.mkdir(join(dir, "edit/lib"), { recursive: true })
  await fs.copyFile(join(kit, "lib/shots.js"), join(dir, engine))

  const touches = (c) =>
    c.start < start + length - 0.001 && c.start + c.length > start + 0.001
  // The lowest free row, so the timeline stays compact.
  const row = (from) => {
    const taken = new Set(others.filter(touches).map((c) => c.track))
    let track = from
    while (taken.has(track)) track++
    return track
  }
  const heading = title ?? replaced?.attrs["data-title"]
  const first = from ?? replaced?.attrs["data-from"]
  const pad = "\n      "
  const track = row(0)
  const attributes = [
    `class="clip"`,
    `id="${key}"`,
    `data-shot="${shot.name}"`,
    `data-start="${start}"`,
    `data-duration="${length}"`,
    `data-track-index="${track}"`,
    `data-bg="${colors.bg}"`,
    `data-ink="${colors.ink}"`,
    `data-accent="${colors.accent}"`,
    `data-font="${face}"`,
    ...(heading ? [`data-title="${escape(heading)}"`] : []),
    ...(first !== undefined ? [`data-from="${escape(String(first))}"`] : []),
  ]
  let block = `${pad}<div ${attributes.join(" ")}>${lines.map(escape).join("\n")}</div>`
  if (sound && shot.sound) {
    const file = "edit/sfx/" + basename(shot.sound)
    await fs.mkdir(join(dir, "edit/sfx"), { recursive: true })
    await fs.copyFile(join(kit, "sfx", shot.sound), join(dir, file))
    block += `${pad}<audio id="${key}-sound" src="${file}" data-start="${start}" data-duration="${Math.min(length, shot.soundLength)}" data-track-index="${row(Math.max(10, track + 1))}" data-volume="0.35"></audio>`
  }

  // Shots go above footage and under captions. Transitions go above it all.
  const direct = others.filter((c) => c.parents.at(-1) === stage.node && c.at)
  const last = shot.transition
    ? direct.length - 1
    : direct.findLastIndex(
        (c) =>
          c.tag === "video" ||
          "data-cut" in c.attrs ||
          c.attrs["data-effect"] ||
          (c.attrs["data-shot"] && !isTransition(c.attrs))
      )
  const partner = direct[last + 1]
  const after =
    last >= 0 && partner?.attrs.id === direct[last].attrs.id + "-sound"
      ? partner
      : direct[last]
  const spot = after ? after.at.endOffset : stage.at.startTag.endOffset
  const edits = [
    ...old.map((el) => ({ ...lineOf(cutFile.html, el.at), text: "" })),
    { from: spot, to: spot, text: block },
  ]
  const total = Number(stage.attrs["data-duration"]) || 0
  const end = round(start + length)
  // A part keeps the length of the whole video.
  const grows = end > total && !shot.transition && !part.n
  if (grows) {
    const attribute = stage.at.startTag.attrs["data-duration"]
    if (attribute)
      edits.push({
        from: attribute.startOffset,
        to: attribute.endOffset,
        text: `data-duration="${end}"`,
      })
  }
  let html = cutFile.html
  for (const edit of edits.sort((a, b) => b.from - a.from || b.to - a.to))
    html = html.slice(0, edit.from) + edit.text + html.slice(edit.to)
  html = fontStyle(html, face)
  // Checks look for this in the page. The engine fills it in.
  const registry = /__timelines/.test(html)
    ? ""
    : "    <script>window.__timelines = window.__timelines || {}</script>\n"
  if (!all.some((el) => el.tag === "script" && el.attrs.src === engine)) {
    const end = html.search(/[ \t]*<\/body>/i)
    const place = end < 0 ? html.length : end
    html =
      html.slice(0, place) +
      registry +
      `    <script src="${engine}"></script>\n` +
      html.slice(place)
  }
  await save(cutFile.file, cutFile.html, html)

  const notes = []
  const over = others.filter(
    (c) => c.attrs["data-shot"] && touches(c) && !isTransition(c.attrs)
  )
  if (over.length && !shot.transition)
    notes.push(
      `It overlaps ${over.map((c) => `${c.attrs.id} (${c.start}s to ${round(c.start + c.length)}s)`).join(" and ")}, and only one of them can be seen. Give it another start.`
    )
  if (grows) notes.push(`The video is now ${end}s long.`)
  notes.push(...outside(part, start, end))
  return {
    id: key,
    text:
      `Added ${shot.name} as ${key} from ${start}s to ${end}s` +
      (sound && shot.sound ? ", with a sound" : "") +
      `. Change its words in the element's text, one per line. Look at frames around ${round(start + length * 0.7)}s to check it.` +
      notes.map((note) => " " + note).join(""),
  }
}
function readable(color) {
  const n = parseInt(color.slice(1), 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) =>
    Math.pow(v / 255, 2.2)
  )
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "#111114" : "#ffffff"
}
// Take an element's own line with it.
function lineOf(html, { startOffset, endOffset }) {
  const before = html.slice(0, startOffset).match(/\n[ \t]*$/)?.[0].length ?? 0
  return { from: startOffset - before, to: endOffset }
}

async function remove(dir, id) {
  const { file, html, all, stage } = await open(dir)
  id = partOf(stage).name(id)
  const old = all.filter((el) => [id, id + "-sound"].includes(el.attrs.id))
  if (!old.some((el) => el.attrs.id === id && el.attrs["data-shot"]))
    throw Error(`There is no shot with the id ${id}.`)
  await save(
    file,
    html,
    cut(
      html,
      old.map((el) => el.at)
    )
  )
  return `Removed ${id}. The other shots kept their times.`
}

const usage = `shots list
shots add NAME [--text "ONE|TWO"] [--at SECONDS] [--for SECONDS] [--title "…"] [--from NUMBER] [--look NAME] [--bg "#f3efe6"] [--ink "#111114"] [--accent "#e63322"] [--font "Inter"] [--id ID] [--no-sound] [--video FOLDER]
shots remove ID [--video FOLDER]

Separate lines of text with |. Without --at, a shot follows the last one. --look takes the colours and font of a motion look. Without it, they carry over from the shot before. Adding with an existing --id replaces that shot.`

const describe = () =>
  catalogue
    .map((s) => `${s.name} (${s.duration}s): ${s.summary}. Words: ${s.words}`)
    .join("\n")

async function command(args) {
  const [action, target, ...rest] = args
  if (action === "list") return describe()
  if (!["add", "remove"].includes(action) || !target) return usage
  const names = {
    at: "at",
    for: "duration",
    text: "text",
    title: "title",
    bg: "background",
    ink: "ink",
    accent: "accent",
    font: "font",
    from: "from",
    look: "look",
    id: "id",
    video: "video",
  }
  const options = { name: target }
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i].replace(/^--/, "")
    if (flag === "no-sound") options.sound = false
    else if (names[flag] && rest[i + 1] !== undefined)
      options[names[flag]] = rest[++i]
    else throw Error(`Unknown option ${rest[i]}.\n${usage}`)
  }
  for (const key of ["at", "duration", "from"])
    if (options[key] !== undefined) options[key] = Number(options[key])
  const dir = resolve(options.video || ".")
  return action === "remove"
    ? remove(dir, target)
    : (await add(dir, options)).text
}

module.exports = { shots, shotFile, catalogue, describe, add, remove, command }
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
