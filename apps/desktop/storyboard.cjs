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
  voices,
} = require("./voice.cjs")
const { deliveries, spokenText } = require("./voice-cloud.cjs")

const silence = /^(none|off|no)$/i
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
const usualPause = round(lead + tail)
const text = (value, max) =>
  typeof value === "string" ? value.replace(/\r/g, "").trim().slice(0, max) : ""
const deliveryName = (value) => {
  const name = text(value, 40).toLowerCase()
  return Object.hasOwn(deliveries, name) ? name : ""
}
// How to say it, in the agent's or the user's own words.
const directionText = (value) =>
  text(value, 200)
    .replace(/[[\]\s]+/g, " ")
    .trim()
// How names should sound: [{ word: "Kyiv", say: "Keev" }].
const pronunciations = (value) =>
  (Array.isArray(value) ? value : [])
    .map((p) => ({ word: text(p?.word, 60), say: text(p?.say, 120) }))
    .filter((p) => p.word || p.say)
    .slice(0, 50)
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
  const mainVoice = text(data.voice, 200)
  const mainDelivery = deliveryName(data.delivery)
  const mainDirection = directionText(data.direction)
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
    const voice = text(scene.voice, 200)
    const delivery = deliveryName(scene.delivery)
    const direction = directionText(scene.direction)
    const take = Math.min(99, Math.max(0, Math.floor(Number(scene.take)) || 0))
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
        // The same goes for who says it, and how.
        ...(voice && !silence.test(voice) && voice !== mainVoice && { voice }),
        ...(delivery && delivery !== mainDelivery && { delivery }),
        ...(direction && { direction }),
        ...(take && { take }),
      },
    ]
  })
  const [width, height] = size(data)
  const pause = Math.round(Number(data.pause) * 100) / 100
  const pronunciation = pronunciations(data.pronunciation)
  const volume = Math.round(Number(data.volume) * 100) / 100
  return {
    title: text(data.title, 120),
    look: main,
    voice: mainVoice,
    speed: pace(data.speed),
    ...(mainDelivery && { delivery: mainDelivery }),
    ...(mainDirection && { direction: mainDirection }),
    ...(data.pause !== undefined &&
      pause >= 0 &&
      pause !== usualPause && { pause: Math.min(3, pause) }),
    ...(pronunciation.length && { pronunciation }),
    // Only quieter. Every recording is already as loud as it should be.
    ...(data.volume !== undefined && volume >= 0 && volume < 1 && { volume }),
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
const silent = (board) => silence.test(board.voice)

// Lay the scenes end to end. Without a recording the times are an estimate.
function plan(board, recordings = {}) {
  const shown = silent(board)
  // The quiet between two lines, half before the next and half after the last.
  const quiet = board.pause ?? usualPause
  const before = board.pause === undefined ? lead : round(quiet / 2)
  let at = 0
  const scenes = board.scenes.map((scene, i) => {
    const sound = recordings[scene.id]
    const spoken =
      sound?.duration ??
      (scene.say ? estimateSeconds(spokenText(scene.say), board.speed) : 0)
    const last = i === board.scenes.length - 1
    const length =
      scene.say && !(shown && scene.seconds)
        ? Math.max(1.2, quiet + spoken) + (last ? hold : 0)
        : scene.seconds
    const start = round(at)
    at = round(start + length)
    return { scene, sound, start, duration: round(at - start) }
  })
  return { scenes, duration: at, before, after: quiet - before }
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

const audioTag = (s, track, volume = 1) =>
  `<audio id="voice-${s.id}" src="${s.voice.src}" data-start="${s.voice.start}" data-duration="${s.voice.duration}" data-track-index="${track}" data-volume="${volume}"></audio>`

// Record one line, or find it if it was said this way before. What someone
// heard on the storyboard is what goes in the video.
const recording = new Map()
async function recordLine(dir, board, scene, speaker, { store, signal }) {
  const how = {
    delivery: scene.delivery ?? board.delivery,
    direction: scene.direction,
    // Who is speaking, for the whole video. Another speaker is someone else.
    character: scene.voice ? undefined : board.direction,
    take: scene.take,
    pronunciation: board.pronunciation,
  }
  const name =
    scene.id + "-" + recordingName(speaker, board.speed, scene.say, how)
  const folder = await directory(join(dir, "edit/voice"))
  const file = join(folder, name + ".wav")
  // Hearing a line and recording it all can overlap.
  while (recording.has(file)) await recording.get(file).catch(() => {})
  signal?.throwIfAborted()
  const work = (async () => {
    const notes = join(folder, name + ".json")
    const saved = await fs
      .readFile(notes, "utf8")
      .then(JSON.parse)
      .catch(() => null)
    const exists = await fs.stat(file).catch(() => null)
    if (saved && exists?.size) return saved
    const part = file + ".part"
    try {
      const at = board.scenes.findIndex((s) => s.id === scene.id)
      const near = (other) =>
        other?.say && other.voice === scene.voice
          ? spokenText(other.say)
          : undefined
      const sound = await record(scene.say, {
        voice: speaker,
        speed: board.speed,
        ...how,
        before: near(board.scenes[at - 1]),
        after: near(board.scenes[at + 1]),
        file: part,
        store,
        signal,
      })
      await fs.rename(part, file)
      await atomic(notes, sound)
      return sound
    } finally {
      await fs.rm(part, { force: true })
    }
  })()
  recording.set(file, work)
  try {
    return { ...(await work), src: "edit/voice/" + name + ".wav" }
  } finally {
    recording.delete(file)
  }
}

// Say one scene of the saved storyboard.
async function hear(dir, id, { store, signal } = {}) {
  const board = (await status(dir))?.board
  const scene = board?.scenes.find((s) => s.id === id)
  if (!spokenText(scene?.say ?? ""))
    throw Error("There is nothing to say in this scene.")
  const speaker = await chooseVoice(scene.voice || board.voice, store)
  const { src } = await recordLine(dir, board, scene, speaker, {
    store,
    signal,
  })
  return join(dir, src)
}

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
  const lines = silent(board)
    ? []
    : board.scenes.filter((s) => spokenText(s.say))
  const recordings = {}
  const speakers = new Map()
  if (lines.length) {
    const all = await voices(store)
    const main = await chooseVoice(board.voice, store, all)
    board.voice = main.id
    for (const scene of lines) {
      const speaker = scene.voice
        ? await chooseVoice(scene.voice, store, all)
        : main
      if (speaker === main) delete scene.voice
      else scene.voice = speaker.id
      speakers.set(scene.id, speaker)
    }
    let done = 0
    progress?.(0, lines.length)
    const waiting = [...lines]
    const next = async () => {
      for (let scene; (scene = waiting.shift());) {
        recordings[scene.id] = await recordLine(
          dir,
          board,
          scene,
          speakers.get(scene.id),
          { store, signal }
        )
        progress?.(++done, lines.length)
      }
    }
    const used = [...speakers.values()]
    // A model on this Mac uses the whole processor for one line, and the
    // smallest cloud plans allow two at once.
    const workers = used.some((v) => v.engine)
      ? 1
      : used.some((v) => v.cloud)
        ? 2
        : 3
    await Promise.all(Array.from({ length: workers }, next))
  }
  signal?.throwIfAborted()
  const { scenes, duration, before, after } = plan(board, recordings)
  const times = lines.map((s) => recordings[s.id])
  const lookOf = await lookCommands(board)
  // Voices that were told how to say something, and can't.
  const ignored = [
    ...new Set(
      lines
        .filter(
          (s) =>
            !speakers.get(s.id).delivery &&
            (s.delivery ||
              s.direction ||
              board.delivery ||
              board.direction ||
              spokenText(s.say) !== s.say)
        )
        .map((s) => speakers.get(s.id).name)
    ),
  ]
  const result = {
    board: keyOf(board),
    voice:
      [...new Set([...speakers.values()].map((v) => v.name))].join(", ") ||
      "none",
    // Exact from the voice itself, heard in the recording, or estimated.
    wordTimes: !times.length
      ? "estimated"
      : times.every((t) => t.exact)
        ? "exact"
        : times.every((t) => t.exact || t.times === "heard")
          ? "heard"
          : "estimated",
    ...(ignored.length && { ignored }),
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
        say: spokenText(scene.say),
        show: scene.show,
        ...((scene.look || board.look) && {
          look: scene.look || styleName(board.look),
        }),
        ...(scene.use && { use: scene.use }),
        ...(run.length && { run }),
        ...(sound && {
          voice: {
            src: sound.src,
            start: round(start + before),
            duration: sound.duration,
          },
        }),
        ...(scene.say && {
          words: (
            sound?.words ??
            // Words on screen arrive at reading speed, however long they stay.
            estimateWords(
              spokenText(scene.say),
              0,
              Math.max(
                0.1,
                Math.min(
                  duration - before - after,
                  estimateSeconds(spokenText(scene.say), board.speed)
                )
              )
            )
          ).map((w) => [
            w.text,
            round(start + before + w.start),
            round(start + before + w.end),
          ]),
        }),
      }
    }),
  }
  result.audio = result.scenes
    .filter((s) => s.voice)
    .map((s) => audioTag(s, 20, board.volume))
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
    ...(result.ignored
      ? [
          `${result.ignored.join(" and ")} can’t follow directions, so those lines are read plainly. Tell the user, and that ElevenLabs, Gemini and Cartesia voices can act.`,
        ]
      : []),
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
  storyboard: `The user wants to approve a storyboard before you build this video. Write ${boardFile} as section 1 of the playbook describes, then stop and reply in two or three sentences. Choose the look, shots and effects for each part as "Mix styles by part" describes. If a voice reads it, direct the performance too, as "Direct the voice" describes: every spoken scene says how it is said. Write edit/notes.md too, as "Leave notes for the build" describes. Don't create or change index.html in this turn.`,
  build: `The user approved the storyboard, and its times are set. Read ${boardFile} and ${voiceFile} now, because the user may have edited them. Read edit/notes.md as well, if it is there: it holds what was found and decided while planning, which you may not have seen yourself. Where they differ, the storyboard is right. Then build the whole video from them. This step explicitly asks for sub-agents working in parallel:

1. Write edit/shared.md: the final colours and fonts, every character or object that several scenes show, each saved as a file such as edit/shared/fox.svg, and what each scene hands over to the next. Finish these files now, because every part gets a copy.
2. If you have a build_parts tool, call it. It does steps 2 to 5. Otherwise run \`parts split\` in the video's folder. If it returns parts, start one sub-agent for each part with an assignment, ALL IN ONE MESSAGE so they run in parallel. Name each one exactly with the printed label and give it the printed assignment. With the Agent tool, use subagent_type "chop-editor", the label as description, and run_in_background false. If names allow only lowercase letters, digits and underscores, write "Scenes 1–4" as scenes_1_4.
3. Wait for all of them. Don't build their scenes or end your turn meanwhile.
4. Run \`parts join\`. If a part is missing or broken, start one sub-agent for it again, with the same label. If that fails too, finish it yourself in its folder and run \`parts done\` there.
5. Join again after that. Never merge parts by hand.
6. Review the whole video. Look at both sides of every handover and check the sound: no gap, no jump in colour or size, no doubled effect. Fix that in index.html.
7. Give one reply about the finished video. Leave out parts, sub-agents and folders.

Build it directly in index.html yourself, without steps 1 to 5, if sub-agents are unavailable, the user wants one agent, the video is cut from the user's own footage, or index.html already holds this video and only a few scenes changed. Do the same when \`parts split\` or build_parts says to build it yourself.

These rules apply to whoever builds a scene. Use each scene's start and duration exactly, keep every line of "audio" inside #root unchanged, and land the visuals on the word times. Keep the approved words as they are. Build each scene in its own "look" and with every shot, effect or format its "use" names: the user has seen and approved those choices. A scene's "run" holds commands with the times, colours and font filled in. Run each one in the video's folder, or use the show_look, add_shot and add_effect tools with the same values, before you draw anything else. "looks show" prints how a look moves and code that does it: read all of it, never cut its output, and make every scene in that look move that way. The others put the scene's shots and effects in place. Give them words. If the user or a brand set colours or a font, use those instead. Never draw your own version of one. If one can't be added, say so in your reply. If "audio" is empty, nothing was recorded. That is about the voice only: the video still gets its sound effects. Then the word times are only a guess for words on screen. When those words are spoken in the user’s own footage, take their times from its transcript instead.`,
}

const usage = `voice list
voice make [--voice NAME] [--speed 0.7-1.4] [--video FOLDER]

"make" reads edit/storyboard.json, records each scene's "say" text and writes the times to edit/voiceover.json.`

async function command(args) {
  const [action, ...rest] = args
  if (action === "list") {
    const all = await voices()
    // Voices that speak many languages are listed once.
    const many = all.filter((v) => /^supertonic\/(?!en\/)/.test(v.id))
    return all
      .filter((v) => !many.includes(v))
      .map((v) => [v.name, v.language, v.quality].filter(Boolean).join(", "))
      .concat(
        many.length
          ? `F1 to F5 and M1 to M5 also speak ${[...new Set(many.map((v) => v.language))].join(", ")}. Name one with its language: supertonic/de/f1`
          : []
      )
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

module.exports = {
  clean,
  command,
  hear,
  make,
  plan,
  save,
  status,
  steps,
  summary,
}
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
