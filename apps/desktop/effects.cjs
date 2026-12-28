// Ready-made effects for footage. The gallery lists them, and `effects add`
// puts one in a cut: it finds the person with the Vision helper, copies what the
// cut needs into edit/, and adds one plain element to index.html.
const { promises: fs, existsSync } = require("node:fs")
const { execFile } = require("node:child_process")
const { createHash, randomUUID } = require("node:crypto")
const { basename, dirname, extname, join, resolve, sep } = require("node:path")
const { kit } = require("./studio.cjs")

const folder = join(kit, "effects")
const catalogue = require("./kit/effects/effects.json")
const helper = join(__dirname, "dist/subject")
const longest = 20
const round = (n) => Number(n.toFixed(3))
const escape = (text) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;")

function find(name) {
  const key = String(name).replace(/^#/, "").toLowerCase()
  const effect = catalogue.find((e) => e.name.toLowerCase() === key)
  if (!effect)
    throw Error(
      `There is no effect called ${name}. Choose from: ${catalogue.map((e) => e.name).join(", ")}.`
    )
  return effect
}
// The same shape as a look, so an effect can be named with # in a message.
const effects = () =>
  catalogue.map((effect) => ({
    builtin: true,
    effect: true,
    name: effect.name,
    displayName: effect.title,
    summary: effect.summary,
    group: effect.group,
    words: effect.words,
    detail:
      `Add the ready-made ${effect.name} effect to the user's footage. ${effect.summary}.\n` +
      `Words: ${effect.words}\n` +
      `Usual length: ${effect.duration}s. Place it with the add_effect tool, or run \`effects add ${effect.name} --at SECONDS --text "…"\` in the video's folder (the program is on your PATH, or at ${kit}/bin/effects). Don't rebuild it by hand. If the user didn't say when or which words, choose the moment from what is said in the video and tell them.`,
  }))
// Only the two preview files are served, never the rest of the kit.
function effectFile(pathname) {
  const [, name, file] = pathname.split("/")
  if (
    !catalogue.some((e) => e.name === name) ||
    !/^preview\.(mp4|webp)$/.test(file || "")
  )
    return
  return join(folder, name, file)
}

async function open(dir) {
  const { parse } = await import("parse5")
  const file = join(dir, "index.html")
  const html = await fs.readFile(file, "utf8")
  const all = []
  ;(function visit(node, parents) {
    if (node.attrs)
      all.push({
        node,
        parents,
        tag: node.tagName,
        attrs: Object.fromEntries(node.attrs.map((a) => [a.name, a.value])),
        at: node.sourceCodeLocation,
      })
    for (const child of node.childNodes ?? []) visit(child, [...parents, node])
  })(parse(html, { sourceCodeLocationInfo: true }), [])
  const stage = all.find((el) => "data-composition-id" in el.attrs)
  if (!stage?.at?.endTag)
    throw Error("This video has no HyperFrames stage in index.html yet.")
  const clips = all
    .filter((el) => el.parents.includes(stage.node) && "data-start" in el.attrs)
    .map((el) => ({
      ...el,
      start: Number(el.attrs["data-start"]) || 0,
      length: Number(el.attrs["data-duration"]) || 0,
      track: Number(el.attrs["data-track-index"]) || 0,
    }))
  return { file, html, all, stage, clips }
}
// Several agents can each build a part of one video. The ids in a part start
// with its number, so they stay unique when the parts are joined.
function partOf(stage) {
  const {
    "data-part": n,
    "data-part-from": from,
    "data-part-to": to,
  } = stage.attrs
  if (!/^\d+$/.test(n ?? "")) return { from: 0, name: (id) => id }
  return {
    n: Number(n),
    from: Number(from) || 0,
    to: Number(to) || 0,
    name: (id) => (!id || id.startsWith(`p${n}-`) ? id : `p${n}-${id}`),
  }
}
// What to say about something outside the part's own time.
const outside = ({ n, from, to }, start, end) =>
  n && (start < from - 1.5 || end > to + 0.01 || end <= from)
    ? [`Your part is only from ${from}s to ${to}s. Move it there.`]
    : []
async function save(file, before, html) {
  if ((await fs.readFile(file, "utf8")) !== before)
    throw Error("The cut changed while this was being made. Try again.")
  const temp = join(dirname(file), "." + randomUUID() + ".tmp")
  try {
    await fs.writeFile(temp, html, { flag: "wx" })
    await fs.rename(temp, file)
  } finally {
    await fs.rm(temp, { force: true })
  }
}
function cut(html, ranges) {
  let next = html
  for (const { startOffset, endOffset } of ranges.sort(
    (a, b) => b.startOffset - a.startOffset
  )) {
    // Take the element's own line with it.
    const before =
      next.slice(0, startOffset).match(/\n[ \t]*$/)?.[0].length ?? 0
    next = next.slice(0, startOffset - before) + next.slice(endOffset)
  }
  return next
}

function track(video, start, duration, signal) {
  if (!existsSync(helper))
    throw Error(
      process.platform === "darwin"
        ? "The person finder is missing. Run bun run build."
        : "Effects that follow a person need a Mac."
    )
  return new Promise((done, fail) =>
    execFile(
      helper,
      [video, String(start), String(duration)],
      { maxBuffer: 256 * 1024 * 1024, timeout: 300000, signal },
      (error, stdout, stderr) =>
        !error
          ? done(JSON.parse(stdout))
          : fail(
              Error(
                // Agents' sandboxes block the Mac's video decoder and vision
                // models, which fail with messages that don't say so.
                process.env.CODEX_SANDBOX ||
                  /ANECF|inference plan|Cannot Decode/i.test(stderr)
                  ? "Finding the person needs the Mac’s video decoder and vision models, which this sandbox blocks. Nothing was changed. Run the same command again with permission to run outside the sandbox."
                  : stderr.trim() || "Couldn’t find the person."
              )
            )
    )
  )
}

// Cutouts are saved by source time, so an effect still fits after the clip
// under it is moved or trimmed.
async function follow(dir, clips, from, to, signal) {
  const real = await fs.realpath(dir)
  const shots = clips.filter(
    (c) => c.tag === "video" && c.start < to && c.start + c.length > from
  )
  if (!shots.length)
    throw Error("There is no footage at that time. Effects go over a video.")
  const made = [],
    notes = []
  for (const shot of shots) {
    const src = (shot.attrs.src || "").replace(/^\.\//, "")
    const file = await fs.realpath(resolve(real, src)).catch(() => "")
    if (!src || !file.startsWith(real + sep))
      throw Error(`Can’t read the footage ${src || "in this cut"}.`)
    const rate = Number(shot.attrs["data-playback-rate"]) || 1
    const offset =
      Number(
        shot.attrs["data-playback-start"] ?? shot.attrs["data-media-start"]
      ) || 0
    const first = Math.max(from, shot.start) - shot.start
    const last = Math.min(to, shot.start + shot.length) - shot.start
    const start = Math.max(
      0,
      Math.floor((offset + first * rate - 0.1) * 10) / 10
    )
    const end = Math.ceil((offset + last * rate + 0.1) * 10) / 10
    // The path and size keep apart files that share a name.
    const { size } = await fs.stat(file)
    const stem =
      basename(src, extname(src))
        .replace(/[^\w-]+/g, "-")
        .slice(0, 24) +
      "-" +
      createHash("sha256").update(`${src}\0${size}`).digest("hex").slice(0, 6)
    // Reuse a cutout that already covers this stretch.
    const saved = await fs.readdir(join(dir, "edit/fx")).catch(() => [])
    const match = saved.find((name) => {
      const m = name.match(/^(.*)_([\d.]+)_([\d.]+)\.js$/)
      return m && m[1] === stem && +m[2] <= start && +m[3] >= end
    })
    if (match) {
      made.push(match)
      continue
    }
    const found = await track(file, start, end - start, signal)
    if (found.coverage < 0.01)
      notes.push(
        `No person or main subject was found in ${src} from ${start}s to ${end}s, so parts of this effect won't show.`
      )
    else if (!found.faces)
      notes.push(
        `No face was found in ${src}, so the effect follows the main subject instead.`
      )
    const name = `${stem}_${start}_${end}.js`
    await fs.mkdir(join(dir, "edit/fx"), { recursive: true })
    await fs.writeFile(
      join(dir, "edit/fx", name),
      "// Cutouts and head positions for effects.js. Made by `effects add`.\n;(window.fxTracks = window.fxTracks || []).push(" +
        JSON.stringify({
          src,
          start: found.start,
          rate: found.rate,
          size: found.size,
          head: found.head,
          masks: found.masks,
        }) +
        ")\n"
    )
    made.push(name)
  }
  return { made, notes }
}

const hex = /^#[0-9a-f]{6}$/i
async function add(
  dir,
  { name, at, duration, text, title, accent, id, sound = true },
  signal
) {
  const effect = find(name)
  const cutFile = await open(dir)
  const { stage, all } = cutFile
  const part = partOf(stage)
  id = part.name(id)
  const total = Number(stage.attrs["data-duration"]) || 0
  if (!Number.isFinite(at) || at < 0 || at >= total)
    throw Error(`Choose a start between 0 and ${total} seconds.`)
  if (accent && !hex.test(accent))
    throw Error("Give the colour as six hex digits, such as #ffd400.")
  const wanted = duration ?? effect.duration
  if (!(wanted >= 0.5 && wanted <= longest))
    throw Error(`An effect lasts between 0.5 and ${longest} seconds.`)
  const length = round(Math.min(wanted, total - at))
  if (length < 0.5)
    throw Error("Start the effect earlier. The video ends too soon.")
  const lines = (
    Array.isArray(text) ? text : String(text ?? "").split(/\n|\s*\|\s*/)
  )
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length && !/^(Optional|The counts)/.test(effect.words))
    throw Error(`${effect.name} needs words. ${effect.words}`)

  const old =
    id && all.filter((el) => [id, id + "-sound"].includes(el.attrs.id))
  if (old?.some((el) => el.attrs.id === id && !el.attrs["data-effect"]))
    throw Error(`${id} is already used by something else in the cut.`)
  const used = new Set(all.map((el) => el.attrs.id))
  let key = id
  for (let n = 1; !key; n++) {
    const next = part.name(
      effect.name.replace(/\B[A-Z]/g, (c) => "-" + c).toLowerCase() + "-" + n
    )
    if (!used.has(next)) key = next
  }
  if (!/^[a-z][\w-]{0,60}$/i.test(key))
    throw Error("Use a simple id, such as word-1.")

  const { made, notes } = await follow(
    dir,
    cutFile.clips,
    at,
    at + length,
    signal
  )
  await fs.mkdir(join(dir, "edit/lib"), { recursive: true })
  await fs.copyFile(
    join(kit, "lib/effects.js"),
    join(dir, "edit/lib/effects.js")
  )

  let html = old?.length
    ? cut(
        cutFile.html,
        old.map((el) => el.at)
      )
    : cutFile.html
  if (html !== cutFile.html) await save(cutFile.file, cutFile.html, html)
  const base = html
  const now = await open(dir)
  const { clips } = now
  const layer = Math.max(-1, ...clips.map((c) => c.track)) + 1
  const pad = "\n      "
  const attributes = [
    `class="clip"`,
    `id="${key}"`,
    `data-effect="${effect.name}"`,
    `data-start="${round(at)}"`,
    `data-duration="${length}"`,
    `data-track-index="${layer}"`,
    `data-accent="${accent || effect.accent}"`,
    ...(title ? [`data-title="${escape(title)}"`] : []),
    `style="position: absolute; inset: 0"`,
  ]
  let block = `${pad}<div ${attributes.join(" ")}>${lines.map(escape).join("\n")}</div>`
  if (sound && effect.sound) {
    const file = "edit/sfx/" + basename(effect.sound)
    await fs.mkdir(join(dir, "edit/sfx"), { recursive: true })
    await fs.copyFile(join(kit, "sfx", effect.sound), join(dir, file))
    block += `${pad}<audio id="${key}-sound" src="${file}" data-start="${round(at)}" data-duration="${Math.min(length, effect.soundLength)}" data-track-index="${layer + 1}" data-volume="0.35"></audio>`
  }
  // Just above the footage, so captions and titles added earlier stay on top.
  const direct = clips.filter(
    (c) => c.parents.at(-1) === now.stage.node && c.at
  )
  const last = direct.findLastIndex(
    (c) => c.tag === "video" || "data-cut" in c.attrs || c.attrs["data-effect"]
  )
  const spot =
    last < 0 ? now.stage.at.startTag.endOffset : direct[last].at.endOffset
  html = html.slice(0, spot) + block + html.slice(spot)
  // The engine starts last, after the cutouts it reads.
  const scripts = now.all.filter((el) => el.tag === "script")
  const has = (src) => scripts.some((el) => el.attrs.src === src)
  const engine = "edit/lib/effects.js"
  const fresh = [...new Set(made)]
    .map((n) => "edit/fx/" + n)
    .filter((src) => !has(src))
  if (fresh.length || !has(engine)) {
    const tags = fresh
      .map((src) => `    <script src="${src}"></script>\n`)
      .join("")
    const running = html.search(/[ \t]*<script src="edit\/lib\/effects\.js">/)
    if (running >= 0) html = html.slice(0, running) + tags + html.slice(running)
    else {
      // Name the fonts here, where export looks for the ones to embed.
      const fonts = `    <style data-effects-fonts>\n      .fx-1 { font-family: "Archivo Black" }\n      .fx-2 { font-family: Inter }\n      .fx-3 { font-family: Nunito }\n      .fx-4 { font-family: "IBM Plex Mono" }\n      .fx-5 { font-family: "EB Garamond" }\n    </style>\n`
      const end = html.search(/[ \t]*<\/body>/i)
      const place = end < 0 ? html.length : end
      html =
        html.slice(0, place) +
        fonts +
        tags +
        `    <script src="${engine}"></script>\n` +
        html.slice(place)
    }
  }
  await save(cutFile.file, base, html)
  const over = clips.filter(
    (c) =>
      c.attrs["data-effect"] &&
      c.start < at + length - 0.01 &&
      c.start + c.length > at + 0.01
  )
  if (over.length)
    notes.push(
      `It overlaps ${over.map((c) => `${c.attrs.id} (${c.start}s to ${round(c.start + c.length)}s)`).join(" and ")}. Unless that is on purpose, shorten one so they follow each other.`
    )
  if (length < wanted) notes.push("It was shortened to end with the video.")
  notes.push(...outside(part, at, round(at + length)))
  return {
    id: key,
    text:
      `Added ${effect.name} as ${key} from ${round(at)}s to ${round(at + length)}s` +
      (sound && effect.sound ? ", with a sound" : "") +
      `. Change its words in the element's text, one per line. Look at frames around ${round(at + length / 2)}s to check it.` +
      notes.map((note) => " " + note).join(""),
  }
}

async function remove(dir, id) {
  const { file, html, all, stage } = await open(dir)
  id = partOf(stage).name(id)
  const old = all.filter((el) => [id, id + "-sound"].includes(el.attrs.id))
  if (!old.some((el) => el.attrs.id === id && el.attrs["data-effect"]))
    throw Error(`There is no effect with the id ${id}.`)
  await save(
    file,
    html,
    cut(
      html,
      old.map((el) => el.at)
    )
  )
  return `Removed ${id}.`
}

const usage = `effects list
effects add NAME --at SECONDS [--for SECONDS] [--text "ONE|TWO"] [--title "…"] [--accent "#ffd400"] [--id ID] [--no-sound] [--video FOLDER]
effects remove ID [--video FOLDER]

Separate lines of text with |. Adding with an existing --id replaces that effect.`

const describe = () =>
  catalogue
    .map((e) => `${e.name} (${e.duration}s): ${e.summary}. Words: ${e.words}`)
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
    accent: "accent",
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
  for (const key of ["at", "duration"])
    if (options[key] !== undefined) options[key] = Number(options[key])
  const dir = resolve(options.video || ".")
  return action === "remove"
    ? remove(dir, target)
    : (await add(dir, options)).text
}

module.exports = {
  open,
  save,
  partOf,
  outside,
  cut,
  escape,
  round,
  effects,
  effectFile,
  catalogue,
  describe,
  add,
  remove,
  command,
}
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
