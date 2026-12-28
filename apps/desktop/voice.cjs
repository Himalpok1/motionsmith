// Turns text into spoken audio. The voices on the Mac and the models people
// download work offline. Cloud services and speech models from the user's own API
// connections work too, but only inside the app, which holds the keys. Every
// voice comes out in one format, at one level, with a time for every word.
const { promises: fs, existsSync } = require("node:fs")
const { spawn } = require("node:child_process")
const { createHash, randomUUID } = require("node:crypto")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const { deliveries, isCloud, spokenText } = require("./voice-cloud.cjs")
const models = require("./voice-models.cjs")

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

// The voice for videos that don't name one. It is kept beside the models, where
// agents that work outside the app find it too.
const choiceFile = () => join(models.root(), "default-voice.json")
async function defaultVoice() {
  try {
    const { voice } = JSON.parse(await fs.readFile(choiceFile(), "utf8"))
    return typeof voice === "string" ? voice : ""
  } catch {
    return ""
  }
}
async function setDefaultVoice(id) {
  if (!id) return fs.rm(choiceFile(), { force: true })
  if (typeof id !== "string" || id.length > 200) throw Error("Choose a voice.")
  await fs.mkdir(models.root(), { recursive: true })
  await fs.writeFile(choiceFile(), JSON.stringify({ voice: id }))
}

async function voices(store) {
  const [mac, downloaded, api, cloud, chosen] = await Promise.all([
    macVoices(),
    models.voices(),
    store ? connectionVoices(store).catch(() => []) : [],
    store?.services ? store.services.voices().catch(() => []) : [],
    defaultVoice(),
  ])
  const own = mac.language.split("-")[0]
  const near = (v) => v.language.startsWith(own)
  // Downloaded voices read better and may be published, so they come first
  // where they speak the user's language. Their own accent leads.
  const extra = downloaded.toSorted(
    (a, b) =>
      (b.engine === "kokoro") - (a.engine === "kokoro") ||
      (b.language === mac.language) - (a.language === mac.language)
  )
  const all = [
    ...extra.filter(near),
    ...mac.list,
    ...extra.filter((v) => !near(v)),
    ...api,
    ...cloud,
  ]
  const usual = all.find((v) => v.id === chosen)
  if (usual) usual.usual = true
  return all
}

// "ElevenLabs", "elevenlabs/bella" or "Bella (ElevenLabs)". Two services can
// have a voice with the same name, so the service decides.
function serviceVoice(key, all) {
  const own = all.filter((v) => {
    const names = [v.cloud, v.source?.toLowerCase()]
    return v.cloud && names.some((name) => key.includes(name))
  })
  if (!own.length) return
  const { cloud, source } = own[0]
  const name = key
    .replaceAll(source.toLowerCase(), " ")
    .replaceAll(cloud, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
  return name
    ? own.find((v) => v.name.toLowerCase() === name)
    : (own.find((v) => v.usual) ??
        own.find((v) => /^en/.test(v.language) && !/^untitled/i.test(v.name)) ??
        own[0])
}

// Agents and people write a name. Nothing chosen means the user's usual voice,
// or else the best one here. Only their own choice can be one that costs money.
async function chooseVoice(wanted, store, all) {
  all ??= await voices(store)
  if (!wanted) {
    // Outside the app there are no keys. Another voice would be a surprise.
    if (!store && isCloud(await defaultVoice()))
      throw Error(
        "The user’s voice for new videos belongs to a cloud service, so only the app can record it. Don’t use another voice instead. Ask them to press Make video on the storyboard."
      )
    const best = all.find((v) => v.usual) ?? all.find((v) => !v.source)
    if (!best) throw Error("There is no voice on this Mac to read the script.")
    return best
  }
  const key = String(wanted).trim().toLowerCase()
  const voice =
    all.find((v) => v.id.toLowerCase() === key) ??
    all.find((v) => v.name.toLowerCase() === key) ??
    serviceVoice(key, all)
  if (voice) return voice
  if (isCloud(wanted) && store)
    throw Error(
      "That voice isn’t available with your account. Check the service on the Audio page, or choose another voice."
    )
  if ((/^[a-f0-9]{8}\/.+#/.test(wanted) || isCloud(wanted)) && !store)
    throw Error(
      "That voice belongs to one of the user’s connections, so only the app can use it. Ask them to press Make video on the storyboard."
    )
  const [engine, rest] = key.split("/")
  if (rest && (engine === "kokoro" || models.find(engine)))
    throw Error(
      (engine === "kokoro" ? "Kokoro" : models.find(engine).name) +
        "’s voices aren’t on this Mac. Get them on the Audio page, or choose another voice."
    )
  const names = [...new Set(all.map((v) => v.name))].slice(0, 20).join(", ")
  throw Error(`There is no voice called ${wanted}. Choose from: ${names}.`)
}

// ---- Words ----
const bare = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

// People can write how a name should sound. Returns what to read, and how many
// spoken words belong to each group of written ones.
function pronounce(text, rules = []) {
  const written = text.match(/\S+/g) ?? []
  const known = rules
    .map(({ word, say }) => ({
      from: word.split(/\s+/).map(bare).filter(Boolean),
      to: say.trim().split(/\s+/).filter(Boolean),
    }))
    .filter((r) => r.from.length && r.to.length)
    .sort((a, b) => b.from.length - a.from.length)
  if (!known.length) return { spoken: text }
  const spoken = []
  const groups = []
  for (let i = 0; i < written.length;) {
    const rule = known.find((r) =>
      r.from.every((word, k) => {
        const own = bare(written[i + k] ?? "")
        // "Kyiv's" is the same name. Its ending is still said.
        return own === word || (k === r.from.length - 1 && own === word + "s")
      })
    )
    const count = rule ? rule.from.length : 1
    const part = written.slice(i, i + count)
    let said = part
    if (rule) {
      const open = part[0].match(/^[^\p{L}\p{N}]*/u)[0]
      const last = part.at(-1)
      const ending = last.match(/(?:['’]s)?[^\p{L}\p{N}]*$/iu)[0]
      said = [...rule.to]
      said[0] = open + said[0]
      const plural =
        !/^['’]s/i.test(ending) && bare(last) === rule.from.at(-1) + "s"
      said[said.length - 1] += (plural ? "s" : "") + ending
    }
    groups.push({ written: part, spoken: said.length, changed: !!rule })
    spoken.push(...said)
    i += count
  }
  return groups.some((g) => g.changed)
    ? { spoken: spoken.join(" "), groups }
    : { spoken: text }
}

// How alike two words are, from 0 to 1.
function alike(a, b) {
  if (a === b) return 1
  if (!a || !b) return 0
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    row = next
  }
  return 1 - row[b.length] / Math.max(a.length, b.length)
}

// Put the times of the words that were heard on the words of the script. Words
// that were heard differently, such as "$5", share the time between their
// neighbours. Undefined if too little matches to trust it.
function fitWords(text, found, start, end) {
  const words = (text.match(/\S+/g) ?? []).filter((w) => bare(w))
  if (!words.length || !found?.length) return
  const a = words.map(bare)
  const b = found.map((w) => bare(w.text))
  const best = Array.from(
    { length: a.length + 1 },
    () => new Float64Array(b.length + 1)
  )
  const match = (i, j) => {
    const n = alike(a[i], b[j])
    return n >= 0.6 ? n : -1
  }
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i][j] = Math.max(
        best[i + 1][j],
        best[i][j + 1],
        best[i + 1][j + 1] + match(i, j)
      )
  const times = Array(words.length)
  let matched = 0
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    const n = match(i, j)
    if (n > 0 && best[i][j] === best[i + 1][j + 1] + n) {
      times[i++] = found[j++]
      matched++
    } else if (best[i][j] === best[i + 1][j]) i++
    else j++
  }
  if (matched < Math.max(1, words.length * 0.5)) return
  const done = []
  for (let i = 0; i < words.length;) {
    if (times[i]) {
      done.push({ text: words[i], start: times[i].start, end: times[i].end })
      i++
      continue
    }
    let next = i
    while (next < words.length && !times[next]) next++
    const from = done.at(-1)?.end ?? start
    const to = Math.max(from, times[next]?.start ?? end)
    done.push(...estimateWords(words.slice(i, next).join(" "), from, to))
    i = next
  }
  return done.map((w) => ({ ...w, start: round(w.start), end: round(w.end) }))
}

// Back from the words that were spoken to the ones that were written.
function writtenWords(spoken, groups, words) {
  const tokens = spoken.split(" ")
  let at = 0
  let next = 0
  return groups.flatMap(({ written, spoken: count }) => {
    const own = []
    for (const token of tokens.slice(at, (at += count)))
      if (bare(token) && words[next]) own.push(words[next++])
    if (!own.length) return []
    const start = own[0].start
    const end = own.at(-1).end
    return written.length === 1
      ? [{ text: written[0], start, end }]
      : estimateWords(written.join(" "), start, end)
  })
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

// How many decibels bring a recording to a level. Evening out the level inside
// a line, as before, also took away its whispers and shouts.
async function gain(file, level, signal) {
  const { notes } = await ffmpeg(
    ["-i", file, "-af", "loudnorm=print_format=json", "-f", "null", "-"],
    { signal }
  )
  const now = Number(notes.match(/"input_i"\s*:\s*"([^"]+)"/)?.[1])
  return Number.isFinite(now) && now > -60
    ? Math.min(30, Math.max(-30, level - now))
    : 0
}

// Record one passage. Returns seconds from the start of the file.
async function record(
  text,
  {
    voice,
    speed,
    delivery,
    direction,
    character,
    before,
    after,
    take = 0,
    pronunciation,
    file,
    store,
    signal,
  }
) {
  const written = String(text).replace(/\s+/g, " ").trim()
  // Directions such as [whispers] go to voices that follow them, and nowhere
  // else: they are not words.
  const script = spokenText(written)
  if (!script) throw Error("There is nothing to say.")
  if (script.length > 4000)
    throw Error("Split that narration into more scenes.")
  const { spoken, groups } = pronounce(script, pronunciation)
  const raw = join(tmpdir(), "motionsmith-voice-" + randomUUID())
  const sound = raw + ".wav"
  const wanted = pace(speed)
  try {
    let marks
    // What the voice says about its words, and the speed it leaves to us.
    let said = { speed: 1 }
    if (voice.engine)
      said = await models.speak(spoken, {
        voice,
        speed: wanted,
        take,
        file: raw,
        signal,
      })
    else if (voice.cloud) {
      if (!store?.services) throw Error("Only the app can use a cloud voice.")
      said = await store.services.speak(voice, {
        text:
          voice.delivery && written !== script
            ? pronounce(written, pronunciation).spoken
            : spoken,
        speed: wanted,
        delivery,
        direction,
        character,
        before,
        after,
        take,
        signal,
      })
      await fs.writeFile(raw, said.sound)
    } else if (voice.source) {
      const [ref, name] = voice.id.split(/#(?=[^#]*$)/)
      await fs.writeFile(
        raw,
        await store.speech(ref, {
          voice: name,
          text: spoken,
          speed: wanted,
          signal,
        })
      )
    } else
      marks = JSON.parse(
        (
          await run(helper, [voice.system, String(wanted), raw], {
            // Dashes confuse the word times. A comma is the same pause.
            input: spoken.replace(/[—–]/g, ","),
            signal,
          })
        ).text
      )
    const rest = Math.abs(said.speed - 1) > 0.005 ? said.speed : 1
    // One level and format for every voice, without the silence at the end.
    // The whole line gets the same change, so what is soft in it stays soft.
    const tempo = rest === 1 ? "" : `atempo=${rest.toFixed(4)},`
    const level = voice.delivery ? (deliveries[delivery]?.level ?? 0) : 0
    const change = await gain(raw, -16 + level, signal)
    await ffmpeg(
      [
        "-i",
        raw,
        "-af",
        `${tempo}volume=${change.toFixed(2)}dB,alimiter=limit=0.84:level=false`,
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
    let timed =
      said.words?.map((w) => ({
        ...w,
        start: w.start / rest,
        end: w.end / rest,
      })) ??
      (marks && heard(spoken, marks))
    // Only Kokoro and the Mac's voices are sure to use the words of the script.
    if (timed && (groups || voice.cloud))
      timed = fitWords(spoken, timed, from, end)
    let how = timed ? "exact" : "estimated"
    if (!timed) {
      const words = await models.listen(sound, signal).catch((error) => {
        if (signal?.aborted) throw error
      })
      timed = fitWords(
        spoken,
        // A word that seems to start in a silence starts when that ends.
        words?.map((w) => {
          const gap = gaps.find((g) => g.start <= w.start && g.end > w.start)
          const start = gap ? gap.end : w.start
          return { ...w, start, end: Math.max(w.end, start + 0.06) }
        }),
        from,
        end
      )
      if (timed) {
        how = "heard"
        // Hearing gives the start of each word. It lasts until the next one.
        timed.forEach((w, i) => (w.end = timed[i + 1]?.start ?? end))
      }
    }
    timed ??= estimateWords(spoken, from, end)
    if (groups)
      timed = writtenWords(
        spoken,
        groups,
        timed.filter((w) => bare(w.text))
      )
    const words = timed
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
    return { duration: round(end), words, exact: how === "exact", times: how }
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

// The same line said the same way has the same name, so it is recorded once.
const recordingName = (
  voice,
  speed,
  text,
  { delivery, direction, character, take, pronunciation } = {}
) => {
  const written = text.replace(/\s+/g, " ").trim()
  const line = spokenText(written)
  const { spoken } = pronounce(line, pronunciation)
  const more = {
    ...(voice.model && { model: voice.model }),
    ...(voice.delivery && delivery && { delivery }),
    ...(voice.directs && direction && { direction }),
    ...(voice.directs && character && { character }),
    ...(voice.delivery && written !== line && { written }),
    ...(voice.varies && take && { take }),
    ...(spoken !== line && { spoken }),
  }
  return createHash("sha256")
    .update(
      JSON.stringify([
        voice.id,
        pace(speed),
        line,
        // Recordings from before these choices keep their names.
        ...(Object.keys(more).length ? [more] : []),
      ])
    )
    .digest("hex")
    .slice(0, 8)
}

module.exports = {
  chooseVoice,
  defaultVoice,
  estimateSeconds,
  estimateWords,
  fitWords,
  heard,
  markedWords,
  pace,
  pronounce,
  record,
  recordingName,
  setDefaultVoice,
  speechModel,
  voices,
  writtenWords,
}
