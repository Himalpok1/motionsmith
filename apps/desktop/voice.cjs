// Turns text into spoken audio. The voices on the Mac and Kokoro's work offline
// and report when each word is said. A speech model from one of the user's own API
// connections works too, but only inside the app, which holds the key.
const { promises: fs, existsSync } = require("node:fs")
const { spawn } = require("node:child_process")
const { createHash, randomUUID } = require("node:crypto")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const kokoro = require("./kokoro.cjs")

const helper = join(__dirname, "dist/speak")
const speechModel = /(^|[^a-z])(tts|kokoro|orpheus|piper|xtts|speech|voice)/i
const slowest = 0.7
const fastest = 1.4
const round = (n) => Number(n.toFixed(3))
const pace = (speed) =>
  round(Math.min(fastest, Math.max(slowest, Number(speed) || 1)))

function run(command, args, { input, signal, timeout = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { signal, timeout })
    const out = []
    let problem = ""
    child.stdout.on("data", (data) => out.push(data))
    child.stderr.on("data", (data) => (problem = (problem + data).slice(-4000)))
    child.stdin.on("error", () => {})
    child.on("error", reject)
    child.on("close", (code) =>
      code === 0
        ? resolve({ text: Buffer.concat(out).toString("utf8"), notes: problem })
        : reject(
            Error(problem.trim().split("\n").at(-1) || "The voice stopped.")
          )
    )
    child.stdin.end(input ?? "")
  })
}
const ffmpeg = (args, options) =>
  run(
    process.env.HYPERFRAMES_FFMPEG_PATH || "ffmpeg",
    ["-hide_banner", "-nostdin", "-y", ...args],
    options
  )

async function macVoices() {
  if (!existsSync(helper)) return { language: "en-US", list: [] }
  const { voices, language } = JSON.parse((await run(helper, ["voices"])).text)
  // The best voices for this Mac's language come first.
  const order = ["Ava", "Zoe", "Evan", "Samantha", "Daniel", "Karen"]
  const rank = (v) =>
    order.indexOf(v.name) + 1 ||
    (/\.synthesis\./.test(v.system) ? 300 : 0) +
      (/\.eloquence\./.test(v.system) ? 200 : 100)
  const near = (v) =>
    v.language === language
      ? 0
      : v.language.split("-")[0] === language.split("-")[0]
        ? 1
        : 2
  const list = voices
    .map((v) => ({
      // macOS changes a voice's own identifier when it swaps in a better
      // version, so remember voices by name and language.
      id: "mac/" + v.language + "/" + v.name,
      name: v.name.replace(/ \((Enhanced|Premium)\)$/, ""),
      language: v.language,
      quality: ["", "", "Enhanced", "Premium"][v.quality] || "",
      score: v.quality,
      system: v.id,
    }))
    .sort(
      (a, b) =>
        near(a) - near(b) ||
        b.score - a.score ||
        rank(a) - rank(b) ||
        a.language.localeCompare(b.language) ||
        a.name.localeCompare(b.name)
    )
    .map(({ score, ...voice }) => voice)
  return { language, list }
}

// "<connection>/<model>#<voice>"
async function connectionVoices(store) {
  const found = []
  for (const connection of await store.list()) {
    if (connection.format !== "openai") continue
    for (const model of connection.models) {
      if (!speechModel.test(model.id)) continue
      const ref = connection.id + "/" + model.id
      for (const name of await store.speechVoices(ref))
        found.push({
          id: ref + "#" + name,
          name,
          language: "",
          quality: "",
          source: connection.name,
          local: connection.local,
        })
    }
  }
  return found
}

async function voices(store) {
  const [mac, ready, api] = await Promise.all([
    macVoices(),
    kokoro.installed(),
    store ? connectionVoices(store).catch(() => []) : [],
  ])
  const own = mac.language.split("-")[0]
  const near = (v) => v.language.startsWith(own)
  // Kokoro reads better and may be published, so it comes first where it
  // speaks the user's language. Their own accent leads.
  const extra = (ready ? kokoro.voices : []).toSorted(
    (a, b) => (b.language === mac.language) - (a.language === mac.language)
  )
  return [
    ...extra.filter(near),
    ...mac.list,
    ...extra.filter((v) => !near(v)),
    ...api,
  ]
}

// Agents and people write a name. Nothing chosen means the best one here.
async function chooseVoice(wanted, store) {
  const all = await voices(store)
  if (!wanted) {
    const best = all.find((v) => !v.source)
    if (!best) throw Error("There is no voice on this Mac to read the script.")
    return best
  }
  const key = String(wanted).trim().toLowerCase()
  const voice =
    all.find((v) => v.id.toLowerCase() === key) ??
    all.find((v) => v.name.toLowerCase() === key)
  if (voice) return voice
  if (/^[a-f0-9]{8}\/.+#/.test(wanted) && !store)
    throw Error(
      "That voice belongs to one of the user’s connections, so only the app can use it. Ask them to press Make video on the storyboard."
    )
  if (/^kokoro\//i.test(wanted))
    throw Error(
      "Kokoro’s voices aren’t on this Mac. Get them from the storyboard, or choose another voice."
    )
  const names = [...new Set(all.map((v) => v.name))].slice(0, 20).join(", ")
  throw Error(`There is no voice called ${wanted}. Choose from: ${names}.`)
}

// Give each word a share of the time by its length, with room for the pauses
// that punctuation brings. Used when a voice doesn't say when it speaks.
function estimateWords(text, start, end) {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const spoken = words.map((w) => 1.6 + w.replace(/[^\p{L}\p{N}]/gu, "").length)
  const pauses = words.map((w, i) =>
    i === words.length - 1
      ? 0
      : /[.!?…]["”’)]?$/.test(w)
        ? 6
        : /[,;:—]$/.test(w)
          ? 3
          : 0
  )
  const total = [...spoken, ...pauses].reduce((a, b) => a + b, 0)
  const unit = total ? (end - start) / total : 0
  let at = start
  return words.map((text, i) => {
    const from = at
    at += spoken[i] * unit
    const word = { text, start: round(from), end: round(at) }
    at += pauses[i] * unit
    return word
  })
}

// How long a script takes to read, before there is a recording.
function estimateSeconds(text, speed = 1) {
  const units = estimateWords(text, 0, 1)
  if (!units.length) return 0
  // A digit takes about as long to say as a short word.
  const letters =
    text.replace(/[^\p{L}\p{N}]/gu, "").length +
    3 * (text.match(/\d/g) || []).length
  const stops = (text.match(/[.!?…](\s|$)/g) || []).length
  const commas = (text.match(/[,;:—]\s/g) || []).length
  return round(
    (units.length * 0.1 + letters * 0.05 + stops * 0.28 + commas * 0.16) /
      pace(speed)
  )
}

// The marks point into the text, so punctuation and spelling come from there.
function markedWords(text, { marks, rate, bytesPerFrame, duration }) {
  const words = [...text.matchAll(/\S+/g)].filter((m) =>
    /[\p{L}\p{N}]/u.test(m[0])
  )
  return words
    .flatMap((word) => {
      const from = word.index
      const to = from + word[0].length
      const mark =
        marks.find((m) => m.at >= from && m.at < to) ??
        marks.find((m) => m.at + m.length > from && m.at < to)
      return mark
        ? [{ text: word[0], start: mark.offset / bytesPerFrame / rate }]
        : []
    })
    .map((word, i, all) => ({
      ...word,
      start: round(word.start),
      end: round(all[i + 1]?.start ?? duration),
    }))
}

// Some voices, and some versions of macOS, report few word times or none.
// Undefined then, so the times are estimated instead of missing.
function heard(text, marks) {
  const words = markedWords(text, marks)
  const said = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
  return words.length > said / 2 ? words : undefined
}

// Where the sound starts and stops, so words end at a pause and not after it.
async function silences(file, signal) {
  const { notes } = await ffmpeg(
    ["-i", file, "-af", "silencedetect=n=-42dB:d=0.12", "-f", "null", "-"],
    { signal }
  )
  const found = []
  for (const [, kind, time] of notes.matchAll(
    /silence_(start|end): (-?[\d.]+)/g
  )) {
    if (kind === "start") found.push({ start: Math.max(0, Number(time)) })
    else if (found.length) found.at(-1).end = Number(time)
  }
  return found
}

// Record one passage. Returns seconds from the start of the file.
async function record(text, { voice, speed, file, store, signal }) {
  const script = String(text).replace(/\s+/g, " ").trim()
  if (!script) throw Error("There is nothing to say.")
  if (script.length > 4000)
    throw Error("Split that narration into more scenes.")
  const raw = join(tmpdir(), "motionsmith-voice-" + randomUUID())
  const sound = raw + ".wav"
  try {
    let marks
    let timed
    if (voice.engine)
      timed = (
        await kokoro.speak(script, {
          voice,
          speed: pace(speed),
          file: raw,
          signal,
        })
      ).words
    else if (voice.source) {
      const [ref, name] = voice.id.split(/#(?=[^#]*$)/)
      await fs.writeFile(
        raw,
        await store.speech(ref, {
          voice: name,
          text: script,
          speed: pace(speed),
          signal,
        })
      )
    } else
      marks = JSON.parse(
        (
          await run(helper, [voice.system, String(pace(speed)), raw], {
            // Dashes confuse the word times. A comma is the same pause.
            input: script.replace(/[—–]/g, ","),
            signal,
          })
        ).text
      )
    // One level and format for every voice, without the silence at the end.
    await ffmpeg(
      [
        "-i",
        raw,
        "-af",
        "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-ar",
        "48000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        "-f",
        "wav",
        sound,
      ],
      { signal }
    )
    const gaps = await silences(sound, signal)
    const length = await duration(sound, signal)
    const last = gaps.at(-1)
    const end =
      last && (last.end ?? length) >= length - 0.05
        ? Math.min(length, last.start + 0.06)
        : length
    const from = gaps[0]?.start < 0.02 ? (gaps[0].end ?? 0) : 0
    const marked = timed ?? (marks && heard(script, marks))
    const words = (marked ?? estimateWords(script, from, end))
      .filter((w) => w.start < end)
      .map((w) => {
        const stop = Math.min(w.end, end)
        const gap = gaps.find((g) => g.start > w.start + 0.05 && g.start < stop)
        return {
          ...w,
          start: round(w.start),
          end: round(gap ? gap.start : stop),
        }
      })
    await ffmpeg(
      ["-i", sound, "-t", String(end), "-c:a", "pcm_s16le", "-f", "wav", file],
      { signal }
    )
    return { duration: round(end), words, exact: !!marked }
  } finally {
    await Promise.all([raw, sound].map((f) => fs.rm(f, { force: true })))
  }
}

// These files are always 48 kHz, mono and 16 bit. Read the size of the sound.
async function duration(file) {
  const data = await fs.readFile(file)
  const at = data.indexOf("data", 12, "latin1")
  if (at < 0) throw Error("The voice made no sound.")
  return Math.min(data.readUInt32LE(at + 4), data.length - at - 8) / 96000
}

const recordingName = (voice, speed, text) =>
  createHash("sha256")
    .update(
      JSON.stringify([voice.id, pace(speed), text.replace(/\s+/g, " ").trim()])
    )
    .digest("hex")
    .slice(0, 8)

module.exports = {
  chooseVoice,
  estimateSeconds,
  estimateWords,
  heard,
  markedWords,
  pace,
  record,
  recordingName,
  speechModel,
  voices,
}
