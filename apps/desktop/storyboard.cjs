// A storyboard is the plan for a video: what is said and shown in each scene.
// The agent writes edit/storyboard.json, the user edits and approves it in the
// app, and recording the voice fixes the time of every scene and word in
// edit/voiceover.json. Agents build the video from those two files.
const { promises: fs } = require("node:fs")
const { createHash } = require("node:crypto")
const { join, resolve } = require("node:path")
const { atomic, directory } = require("./projects.cjs")
const { localFile } = require("./style-media.cjs")
const shots = require("./kit/shots/shots.json")
const effects = require("./kit/effects/effects.json")
const {
  chooseVoice,
  estimateSeconds,
  estimateWords,
  pace,
  record,
  recordingName,
} = require("./voice.cjs")

const boardFile = "edit/storyboard.json"
const voiceFile = "edit/voiceover.json"
const maxScenes = 60
// Quiet time around each line, so scenes don't run into each other.
const lead = 0.3
const tail = 0.35
const hold = 1
// How many ready-made shots, effects and formats one scene can name.
const maxUse = 4
const round = (n) => Number(n.toFixed(2))
const text = (value, max) =>
  typeof value === "string" ? value.replace(/\r/g, "").trim().slice(0, max) : ""
// Styles are named the way people type them, so a # is fine.
const styleName = (value) =>
  text(value, 200)
    .replace(/^[#\s]+/, "")
    .slice(0, 80)
    .trim()
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase()
const sizes = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:5": [1080, 1350],
}

function size(data) {
  const named = sizes[data.size] ?? sizes[data.format]
  if (named) return named
  const [w, h] = String(data.size ?? "")
    .match(/\d+/g)
    ?.map(Number) ?? [data.width, data.height]
  return w >= 240 && h >= 240 && w <= 4096 && h <= 4096
    ? [Math.round(w), Math.round(h)]
    : sizes["16:9"]
}

// Agents and older files vary a little. Everything after this has one shape.
function clean(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.scenes))
    throw Error("The storyboard needs a list of scenes.")
  const used = new Set()
  // Kept as it was written, or videos approved earlier would need it again.
  const main = text(data.look, 80)
  const scenes = data.scenes.slice(0, maxScenes).flatMap((scene) => {
    if (!scene || typeof scene !== "object") return []
    const say = text(
      scene.say ?? scene.narration ?? scene.voiceover,
      2000
    ).replace(/\s+/g, " ")
    const show = text(scene.show ?? scene.visual ?? scene.visuals, 1500)
    const planned = Number(scene.seconds ?? scene.duration)
    const seconds =
      planned > 0 ? round(Math.min(600, Math.max(0.5, planned))) : say ? 0 : 3
    const name =
      text(String(scene.id ?? ""), 40)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "scene"
    let id = /^\d/.test(name) ? "scene-" + name : name
    for (let n = 2; used.has(id); n++) id = name + "-" + n
    used.add(id)
    const look = styleName(scene.look)
    const use = [
      ...new Set([scene.use ?? []].flat().map(styleName).filter(Boolean)),
    ].slice(0, maxUse)
    return [
      {
        id,
        say,
        show,
        // A voice decides how long a spoken scene is. Without one, words are
        // only shown, so the planned length counts. Keep it either way: the
        // user can still change the voice.
        ...(seconds && { seconds }),
        // Only what differs from the rest of the video. A scene without a look
        // follows the main one, also after the user changes it.
        ...(look && !sameName(look, styleName(main)) && { look }),
        ...(use.length && { use }),
      },
    ]
  })
  const [width, height] = size(data)
  return {
    title: text(data.title, 120),
    look: main,
    voice: text(data.voice, 200),
    speed: pace(data.speed),
    width,
    height,
    scenes,
  }
}
const keyOf = (board) =>
  createHash("sha256").update(JSON.stringify(board)).digest("hex")
// One scene to a line keeps the file short for an agent to read.
const compact = ({ scenes, audio, ...rest }) =>
  `{${JSON.stringify(rest).slice(1, -1)},\n"scenes":[\n${scenes.map((s) => JSON.stringify(s)).join(",\n")}\n],\n"audio":[\n${audio.map((a) => JSON.stringify(a)).join(",\n")}\n]}\n`
const silent = (board) => /^(none|off|no)$/i.test(board.voice)

// Lay the scenes end to end. Without a recording the times are an estimate.
function plan(board, recordings = {}) {
  const shown = silent(board)
  let at = 0
  const scenes = board.scenes.map((scene, i) => {
    const sound = recordings[scene.id]
    const spoken =
      sound?.duration ??
      (scene.say ? estimateSeconds(scene.say, board.speed) : 0)
    const last = i === board.scenes.length - 1
    const length =
      scene.say && !(shown && scene.seconds)
        ? Math.max(1.2, lead + spoken + tail) + (last ? hold : 0)
        : scene.seconds
    const start = round(at)
    at = round(start + length)
    return { scene, sound, start, duration: round(at - start) }
  })
  return { scenes, duration: at }
}

// The commands that put the approved shots and effects of a scene in place.
// Agents follow a command, but redraw a shot that they only know by name.
function commands({ use = [] }, start, duration, style = "") {
  const items = use.flatMap((name) => {
    const find = (list) => list.find((item) => sameName(item.name, name))
    const shot = find(shots)
    const item = shot ?? find(effects)
    return item ? [{ item, program: shot ? "shots" : "effects" }] : []
  })
  const seen = items.filter(({ item }) => !item.transition)
  // Shots take turns in their scene. Only one can be seen at a time.
  const share = duration / (seen.length || 1)
  return items.map(({ item, program }) => {
    const command = `${program} add ${item.name}`
    if (item.transition)
      return `${command} --at ${round(Math.max(0, start - item.duration / 2))}${style}`
    const at = start + seen.findIndex((s) => s.item === item) * share
    return `${command} --at ${round(at)} --for ${round(Math.min(20, share))} --text "…"${program === "shots" ? style : ""} (${item.words})`
  })
}
// How each look moves comes before the first scene that has it. Its shots take
// its colours, but keep the accent and headline font of the main look.
async function lookCommands(board) {
  const all = await require("./looks.cjs").looks()
  const find = (name) => name && all.find((look) => sameName(look.name, name))
  const main = find(styleName(board.look))
  const seen = new Set()
  return (scene) => {
    const look = scene.look ? find(scene.look) : main
    if (!look) return { first: [], style: "" }
    const first = seen.has(look) ? [] : [`looks show ${look.name}`]
    seen.add(look)
    const { accent, font } = (main ?? look).moves
    const kept =
      main && look !== main ? ` --accent "${accent}" --font "${font}"` : ""
    return { first, style: ` --look ${look.name}${kept}` }
  }
}

async function readJSON(dir, name) {
  const file = await localFile(dir, name, 4 * 1024 * 1024).catch(() => null)
  if (!file) return
  return JSON.parse(await fs.readFile(file, "utf8"))
}
async function status(dir) {
  let board
  try {
    const data = await readJSON(dir, boardFile)
    if (!data) return null
    board = clean(data)
  } catch {
    // A half-written or broken file must not get in the way of the chat.
    return null
  }
  if (!board.scenes.length) return null
  return describe(board, await readJSON(dir, voiceFile).catch(() => null))
}
function describe(board, voiceover) {
  const key = keyOf(board)
  const approved = voiceover?.board === key
  const { scenes, duration } = plan(board)
  return {
    board,
    key,
    approved,
    duration: approved ? voiceover.duration : duration,
    seconds: approved
      ? voiceover.scenes.map((s) => s.duration)
      : scenes.map((s) => s.duration),
  }
}

// Save what the user changed. `base` is the version they were looking at.
async function save(dir, board, base) {
  const now = await status(dir)
  if (now && now.key !== base)
    throw Error("The storyboard changed while you were editing it.")
  const next = clean(board)
  await directory(join(dir, "edit"))
  await atomic(join(dir, boardFile), next)
  return describe(next, await readJSON(dir, voiceFile).catch(() => null))
}

const audioTag = (s, track) =>
  `<audio id="voice-${s.id}" src="${s.voice.src}" data-start="${s.voice.start}" data-duration="${s.voice.duration}" data-track-index="${track}" data-volume="1"></audio>`

// Record every line and write the exact timing. Finished lines are kept, so
// changing one scene only records that scene.
async function make(dir, { voice, speed, store, signal, progress } = {}) {
  const data = await readJSON(dir, boardFile).catch(() => {
    throw Error("edit/storyboard.json is not valid JSON.")
  })
  if (!data) throw Error("Write edit/storyboard.json first.")
  const board = clean({
    ...data,
    ...(voice && { voice }),
    ...(speed && { speed }),
  })
  if (!board.scenes.length) throw Error("The storyboard has no scenes.")
  const lines = silent(board) ? [] : board.scenes.filter((s) => s.say)
  const recordings = {}
  let speaker
  if (lines.length) {
    speaker = await chooseVoice(board.voice, store)
    board.voice = speaker.id
    const folder = await directory(join(dir, "edit/voice"))
    let done = 0
    progress?.(0, lines.length)
    const waiting = [...lines]
    const next = async () => {
      for (let scene; (scene = waiting.shift());) {
        const name =
          scene.id + "-" + recordingName(speaker, board.speed, scene.say)
        const file = join(folder, name + ".wav")
        const notes = join(folder, name + ".json")
        const saved = await fs
          .readFile(notes, "utf8")
          .then(JSON.parse)
          .catch(() => null)
        const exists = await fs.stat(file).catch(() => null)
        if (!saved || !exists?.size) {
          const part = file + ".part"
          try {
            const sound = await record(scene.say, {
              voice: speaker,
              speed: board.speed,
              file: part,
              store,
              signal,
            })
            await fs.rename(part, file)
            await atomic(notes, sound)
            recordings[scene.id] = sound
          } finally {
            await fs.rm(part, { force: true })
          }
        } else recordings[scene.id] = saved
        recordings[scene.id].src = "edit/voice/" + name + ".wav"
        progress?.(++done, lines.length)
      }
    }
    // Kokoro uses the whole processor for one line.
    await Promise.all(speaker.engine ? [next()] : [next(), next(), next()])
  }
  signal?.throwIfAborted()
  const { scenes, duration } = plan(board, recordings)
  const lookOf = await lookCommands(board)
  const result = {
    board: keyOf(board),
    voice: speaker?.name ?? "none",
    wordTimes: !speaker
      ? "estimated"
      : lines.every((s) => recordings[s.id].exact)
        ? "exact"
        : "estimated",
    width: board.width,
    height: board.height,
    duration,
    scenes: scenes.map(({ scene, sound, start, duration }) => {
      const { first, style } = lookOf(scene)
      const run = [...first, ...commands(scene, start, duration, style)]
      return {
        id: scene.id,
        start,
        duration,
        say: scene.say,
        show: scene.show,
        ...((scene.look || board.look) && {
          look: scene.look || styleName(board.look),
        }),
        ...(scene.use && { use: scene.use }),
        ...(run.length && { run }),
        ...(sound && {
          voice: {
            src: sound.src,
            start: round(start + lead),
            duration: sound.duration,
          },
        }),
        ...(scene.say && {
          words: (
            sound?.words ??
            // Words on screen arrive at reading speed, however long they stay.
            estimateWords(
              scene.say,
              0,
              Math.max(
                0.1,
                Math.min(
                  duration - lead - tail,
                  estimateSeconds(scene.say, board.speed)
                )
              )
            )
          ).map((w) => [
            w.text,
            round(start + lead + w.start),
            round(start + lead + w.end),
          ]),
        }),
      }
    }),
  }
  result.audio = result.scenes
    .filter((s) => s.voice)
    .map((s) => audioTag(s, 20))
  await directory(join(dir, "edit"))
  await atomic(join(dir, boardFile), board)
  await atomic(join(dir, voiceFile), compact(result))
  return result
}

function summary(result) {
  return [
    result.audio.length
      ? `Recorded ${result.audio.length} lines with ${result.voice}. The video is ${result.duration}s long.`
      : `There is no voice. The video is ${result.duration}s long.`,
    ...result.scenes.map(
      (s) =>
        `${s.id}: ${s.start}s to ${round(s.start + s.duration)}s` +
        (s.run ?? []).map((command) => "\n  " + command).join("")
    ),
    `Word times (${result.wordTimes}) are in ${voiceFile}, in seconds from the start of the video.`,
    ...(result.audio.length
      ? ["Put these inside #root:", ...result.audio]
      : []),
  ].join("\n")
}

// What the agent is told when the user turns on Storyboard or approves one.
const steps = {
  storyboard: `The user wants to approve a storyboard before you build this video. Write ${boardFile} as section 1 of the playbook describes, then stop and reply in two or three sentences. Choose the look, shots and effects for each part as "Mix styles by part" describes. Don't create or change index.html in this turn.`,
  build: `The user approved the storyboard, and its times are set. Read ${boardFile} and ${voiceFile} now, because the user may have edited them. Build the whole video in index.html from them: use each scene's start and duration exactly, put every line of "audio" inside #root unchanged, and land the visuals on the word times. Keep the approved words as they are. Build each scene in its own "look" and with every shot, effect or format its "use" names: the user has seen and approved those choices. A scene's "run" holds commands with the times, colours and font filled in. Run each one in the video's folder, or use the show_look, add_shot and add_effect tools with the same values, before you draw anything else. "looks show" prints how a look moves and code that does it: read all of it, never cut its output, and make every scene in that look move that way. The others put the scene's shots and effects in place. Give them words. If the user or a brand set colours or a font, use those instead. Never draw your own version of one. If one can't be added, say so in your reply. If "audio" is empty, nothing was recorded. That is about the voice only: the video still gets its sound effects. Then the word times are only a guess for words on screen. When those words are spoken in the user’s own footage, take their times from its transcript instead.`,
}

const usage = `voice list
voice make [--voice NAME] [--speed 0.7-1.4] [--video FOLDER]

"make" reads edit/storyboard.json, records each scene's "say" text and writes the times to edit/voiceover.json.`

async function command(args) {
  const [action, ...rest] = args
  if (action === "list") {
    const all = await require("./voice.cjs").voices()
    return all
      .map((v) => [v.name, v.language, v.quality].filter(Boolean).join(", "))
      .join("\n")
  }
  if (action !== "make") return usage
  const options = {}
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i].replace(/^--/, "")
    if (
      !["voice", "speed", "video"].includes(flag) ||
      rest[i + 1] === undefined
    )
      throw Error(`Unknown option ${rest[i]}.\n${usage}`)
    options[flag] = rest[i + 1]
  }
  return summary(await make(resolve(options.video || "."), options))
}

module.exports = { clean, command, make, plan, save, status, steps, summary }
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
