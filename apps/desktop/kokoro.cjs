// Kokoro is a free voice model (Apache 2.0) that runs on this Mac, so people can
// publish what it reads. The app downloads it once. Speech is made in a process
// of its own: the model needs a lot of memory for a moment, and the phonemizer
// installs handlers that would take the app down with it.
const { createReadStream, createWriteStream, promises: fs } = require("node:fs")
const { spawn } = require("node:child_process")
const { createHash } = require("node:crypto")
const { homedir } = require("node:os")
const { join } = require("node:path")
const { Readable, Transform } = require("node:stream")
const { pipeline } = require("node:stream/promises")

const release =
  "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
const model = {
  name: "kokoro-v1.0.onnx",
  size: 325532387,
  sha256: "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
}
const styles = {
  name: "voices-v1.0.bin",
  size: 28214398,
  sha256: "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
// Agents run outside the app, so the place can't depend on the app's profile.
const folder = () =>
  process.env.MOTIONSMITH_VOICES ||
  join(homedir(), "Library/Application Support/Motionsmith Voices/kokoro-v1.0")

// The phonemizer only knows English. Better voices come first.
const names = {
  a: "f_heart f_bella f_nicole m_fenrir m_michael m_puck f_aoede f_kore f_sarah f_nova f_alloy f_sky f_jessica f_river m_echo m_eric m_liam m_onyx m_adam m_santa",
  b: "f_emma m_george m_fable f_isabella m_lewis m_daniel f_alice f_lily",
}
const voices = Object.entries(names).flatMap(([accent, list]) =>
  list.split(" ").map((name) => ({
    id: "kokoro/" + accent + name,
    name: name[2].toUpperCase() + name.slice(3),
    language: accent === "a" ? "en-US" : "en-GB",
    quality: "",
    engine: "kokoro",
  }))
)

async function installed() {
  if (process.arch !== "arm64") return false
  const sizes = await Promise.all(
    [model, styles].map((file) =>
      fs.stat(join(folder(), file.name)).then(
        (s) => s.size === file.size,
        () => false
      )
    )
  )
  return sizes.every(Boolean)
}

async function hash(file) {
  const sum = createHash("sha256")
  for await (const chunk of createReadStream(file)) sum.update(chunk)
  return sum.digest("hex")
}
async function install({
  signal,
  progress,
  from = release,
  files = [styles, model],
} = {}) {
  if (process.arch !== "arm64")
    throw Error("Kokoro needs a Mac with Apple silicon.")
  const dir = folder()
  await fs.mkdir(dir, { recursive: true })
  const total = files.reduce((n, f) => n + f.size, 0)
  let done = 0
  for (const file of files) {
    const path = join(dir, file.name)
    const had = await fs.stat(path).catch(() => null)
    if (had?.size === file.size && (await hash(path)) === file.sha256) {
      progress?.((done += file.size), total)
      continue
    }
    const part = path + ".part"
    const before = done
    try {
      const response = await fetch(from + file.name, { signal })
      if (!response.ok || !response.body)
        throw Error("The voices could not be downloaded. Try again later.")
      const sum = createHash("sha256")
      await pipeline(
        Readable.fromWeb(response.body),
        new Transform({
          transform(chunk, _, next) {
            done += chunk.length
            sum.update(chunk)
            progress?.(done, total)
            // Never fill the disk with something that isn't the file.
            next(
              done - before > file.size
                ? Error("The download was not the file it should be.")
                : null,
              chunk
            )
          },
        }),
        createWriteStream(part),
        { signal }
      )
      if (sum.digest("hex") !== file.sha256)
        throw Error("The download was damaged. Try again.")
      await fs.rename(part, path)
    } finally {
      await fs.rm(part, { force: true })
    }
  }
}

// Read a passage into a WAV file. Returns when each word is said.
function speak(text, { voice, speed, file, signal }) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [__filename, voice.id.split("/")[1], String(speed), file],
      { signal, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }
    )
    let out = ""
    let problem = ""
    child.stdout.on("data", (data) => (out += data))
    child.stderr.on("data", (data) => (problem = (problem + data).slice(-4000)))
    child.stdin.on("error", () => {})
    child.on("error", reject)
    child.on("close", (code) => {
      try {
        if (code === 0) return resolve(JSON.parse(out))
      } catch {}
      reject(
        Error(problem.trim().split("\n").at(-1) || "Kokoro stopped speaking.")
      )
    })
    child.stdin.end(text)
  })
}

// ---- Words ----
const ones =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " "
  )
const tens =
  "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ")
const pair = (n) =>
  n < 20
    ? ones[n]
    : tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "")
const year = (n) => {
  const last = n % 100
  return (
    pair(Math.floor(n / 100)) +
    " " +
    (last ? (last < 10 ? "oh " : "") + pair(last) : "hundred")
  )
}
const plural = (words) =>
  words.replace(/(y|x)?$/, (end) =>
    end === "y" ? "ies" : end === "x" ? "xes" : "s"
  )
const money = { $: "dollar", "£": "pound", "€": "euro", "¥": "yen" }
const short = { k: "thousand", m: "million", b: "billion", t: "trillion" }
const big = /^(hundred|thousand|million|billion|trillion|[kmbt]n?)\b/i
const titles = {
  mr: "mister",
  mrs: "missus",
  ms: "miz",
  dr: "doctor",
  st: "saint",
  prof: "professor",
  vs: "versus",
  etc: "et cetera",
  "e.g": "for example",
  "i.e": "that is",
  approx: "approximately",
}

// What to say for one written word. Money is said after the number, which can
// be in the next word: "$5 million".
function sayWord(word, next, before) {
  const cash = word.match(/^([$£€¥])(\d[\d,]*(?:\.\d+)?)([kmbt]n?)?$/i)
  if (cash) {
    const unit = cash[3] ? " " + short[cash[3][0].toLowerCase()] : ""
    const wait = !unit && next && big.test(next)
    const [whole, cents] = cash[2].split(".")
    const one = whole === "1" && !cents && !unit
    const name = money[cash[1]] + (one || cash[1] === "¥" ? "" : "s")
    if (wait) return cash[2]
    if (cents?.length === 2 && !unit && /[$£€]/.test(cash[1]))
      return `${whole} ${name}${Number(cents) ? " " + pair(Number(cents)) : ""}`
    return `${cash[2]}${unit} ${name}`
  }
  let said = word
  const owed = before?.match(/^([$£€¥])[\d,.]+$/)
  if (owed && big.test(word))
    said += " " + money[owed[1]] + (owed[1] === "¥" ? "" : "s")
  const date = said.match(/^(1[1-9]|20)(\d\d)(['’]?s)?$/)
  if (date) {
    const n = Number(date[1] + date[2])
    // 2000 to 2009 are read as plain numbers.
    if (n < 2000 || n > 2009) return date[3] ? plural(year(n)) : year(n)
    if (n === 2000 && date[3]) return "two thousands"
  }
  return (
    titles[said.toLowerCase().replace(/\.$/, "")] ??
    said
      .replace(/(\d)[–-](?=\d)/g, "$1 to ")
      .replace(/(\d)[x×](?=\d|$)/gi, "$1 times ")
      .replace(/^[~≈](?=\d)/, "about ")
      .replace(/^[-−](?=\d)/, "minus ")
      .replace(/^#(?=\d)/, "number ")
      .replace(/[/_|–—]+/g, " ")
      .replace(/[^\p{L}\p{M}\p{N}\s'’.,:%&+@°$£€=-]/gu, "")
      .replace(/’/g, "'")
      .trim()
  )
}

// Split a script into words and the pauses after them.
function readWords(text) {
  const words = []
  const raw = text.match(/\S+/g) ?? []
  raw.forEach((token, i) => {
    const [, open, rest] = token.match(/^(["“”'‘([{«]*)(.*)$/su)
    let core = rest.replace(/["“”'’)\]}»;:,.!?¡¿…—–-]+$/u, "")
    const written = rest.slice(core.length)
    let end = written
    // The dot in "Dr." or "e.g." is part of the word.
    if (/^\.[^.]*$/.test(end) && titles[core.toLowerCase()])
      end = raw[i + 1] ? end.slice(1) : end
    // Dashes stuck between words are a pause: "fast—too fast".
    const parts = core.split(/(?<=\p{L})(?:—|–|--|…|\.{3})(?=\p{L})/u)
    core = parts.pop()
    for (const part of parts)
      words.push({ text: part + "—", said: sayWord(part), pause: "—" })
    const bare = (raw[i + 1] ?? "").replace(/^\W+|\W+$/g, "")
    const last = (raw[i - 1] ?? "").replace(/^[^$£€¥\d]+|[^\d]+$/g, "")
    const said = core && sayWord(core, bare, last)
    const pause = end.match(/[.!?…]|[;:,—–]|--/)?.[0] ?? ""
    const mark = { "–": "—", "--": "—" }[pause] ?? pause
    if (said && /[\p{L}\p{N}]/u.test(said))
      words.push({ text: open + core + written, said, pause: mark })
    else if (words.length && /[—–;:,.!?…-]/.test(token))
      // A dash on its own belongs to the word before it.
      words.at(-1).pause ||= "—"
  })
  return words
}

// ---- Sounds ----
// Kokoro learned a shorter spelling than the one eSpeak writes.
const spelling = {
  a: [
    [/ʔn̩/g, "tᵊn"],
    [/n̩/g, "ᵊn"],
    [/l̩/g, "ᵊl"],
    [/oʊ/g, "O"],
    [/ɜːɹ?/g, "ɜɹ"],
    [/ɚ/g, "əɹ"],
    [/ɪə/g, "iə"],
    [/o/g, "ɔ"],
    [/ː/g, ""],
    [/ɾ/g, "T"],
    [/ʔ/g, "t"],
  ],
  b: [
    [/n̩/g, "ᵊn"],
    [/l̩/g, "ᵊl"],
    [/əʊ/g, "Q"],
    [/eə/g, "ɛː"],
    [/iə/g, "ɪə"],
    [/ɚ/g, "əɹ"],
    [/ʔ/g, "t"],
  ],
}
const respell = (sounds, accent) =>
  [
    [/[‍͡]/gu, ""],
    [/eɪ/g, "A"],
    [/aɪ/g, "I"],
    [/aʊ/g, "W"],
    [/ɔɪ/g, "Y"],
    [/tʃ/g, "ʧ"],
    [/dʒ/g, "ʤ"],
    ...spelling[accent],
    [/r/g, "ɹ"],
    [/x|ç/g, "k"],
    [/ɬ/g, "l"],
    [/ɐ/g, "ə"],
    [/g/g, "ɡ"],
    [/\s+/g, " "],
  ]
    .reduce((s, [from, to]) => s.replace(from, to), sounds)
    .trim()

// Each symbol's number in the model. Gaps are symbols it never learned.
const vocabulary = new Map()
for (const [first, symbols] of [
  [1, ";:,.!?"],
  [9, '—…"()“” ̃ʣʥʦʨᵝꭧAI'],
  [31, "O"],
  [33, "Q"],
  [35, "ST"],
  [39, "W"],
  [41, "Yᵊabcdef"],
  [50, "hijklmnopqrstuvwxyzɑɐɒæ"],
  [75, "βɔɕç"],
  [80, "ɖðʤə"],
  [85, "ɚɛɜ"],
  [90, "ɟ"],
  [92, "ɡ"],
  [99, "ɥ"],
  [101, "ɨɪʝ"],
  [110, "ɯɰŋɳɲɴø"],
  [118, "ɸθœ"],
  [123, "ɹ"],
  [125, "ɾɻ"],
  [128, "ʁɽʂʃʈʧ"],
  [135, "ʊʋ"],
  [138, "ʌɣɤ"],
  [142, "χʎ"],
  [147, "ʒʔ"],
  [156, "ˈˌː"],
  [162, "ʰ"],
  [164, "ʲ"],
  [169, "↓"],
  [171, "→↗↘"],
  [177, "ᵻ"],
])
  [...symbols].forEach((symbol, i) => vocabulary.set(symbol, first + i))

// eSpeak joins small words ("in the" becomes one), so find which sounds belong
// to which word by comparing with each word on its own.
function shareSounds(phrase, alone) {
  const spoken = phrase.split(" ")
  const counts = alone.map((s) => s.split(" ").length)
  if (counts.reduce((a, b) => a + b, 0) === spoken.length) {
    let at = 0
    return counts.map((n) => spoken.slice(at, (at += n)).join(" "))
  }
  const soft = /[ˈˌ ]/
  const a = [...phrase].flatMap((c, i) => (soft.test(c) ? [] : [{ c, i }]))
  const b = alone.flatMap((s, word) =>
    [...s].filter((c) => !soft.test(c)).map((c) => ({ c, word }))
  )
  const cost = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j))
  )
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      cost[i][j] = Math.min(
        cost[i - 1][j - 1] + (a[i - 1].c === b[j - 1].c ? 0 : 1.2),
        cost[i - 1][j] + 1,
        cost[i][j - 1] + 1
      )
  const starts = Array(alone.length).fill(undefined)
  for (let i = a.length, j = b.length; i && j;) {
    const step = cost[i][j]
    if (step === cost[i - 1][j - 1] + (a[i - 1].c === b[j - 1].c ? 0 : 1.2)) {
      starts[b[j - 1].word] = a[i - 1].i
      i--
      j--
    } else if (step === cost[i - 1][j] + 1) i--
    else j--
  }
  const chars = [...phrase]
  starts[0] = 0
  for (let k = 1; k < starts.length; k++) {
    let at = Math.max(starts[k] ?? starts[k - 1], starts[k - 1])
    while (at > starts[k - 1] && soft.test(chars[at - 1])) at--
    starts[k] = at
  }
  return starts.map((from, k) => chars.slice(from, starts[k + 1]).join(""))
}

// The phonemizer keeps the first accent it is given, so use one per process.
async function sounds(words, accent, phonemize) {
  const language = accent === "a" ? "en-us" : "en-gb"
  const say = async (text) =>
    respell((await phonemize(text, language)).join(" "), accent)
  for (let i = 0; i < words.length;) {
    let end = i
    while (end < words.length - 1 && !words[end].pause) end++
    const group = words.slice(i, end + 1)
    const alone = []
    for (const word of group) alone.push(await say(word.said))
    const shared = shareSounds(
      await say(group.map((w) => w.said).join(" ")),
      alone
    )
    group.forEach((word, k) => (word.sounds = shared[k].trim()))
    i = end + 1
  }
  return words
}

// The model reads at most 510 symbols, and sounds best with whole sentences.
function passages(words, limit = 380) {
  const size = (w) => [...w.sounds].length + 2
  const found = []
  let rest = words
  while (rest.length) {
    let fits = 0
    for (let n = 0; fits < rest.length; fits++) {
      n += size(rest[fits])
      if (n > limit) break
    }
    let cut = Math.max(1, fits)
    if (cut < rest.length)
      for (const stop of [/[.!?…]/, /[;:,—]/]) {
        const at = rest.slice(0, cut).findLastIndex((w) => stop.test(w.pause))
        if (at < 0) continue
        cut = at + 1
        break
      }
    found.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  return found
}

// ---- Model ----
// The model decides how long to hold each symbol but doesn't return it. Adding
// one more output to the end of the file makes it. The parts of a file in this
// format are merged when it is read.
const lengths = "/encoder/Clip_output_0"
function withLengths(data) {
  const field = (tag, body) =>
    Buffer.concat([Buffer.from([tag, body.length]), body])
  const extra = field(0x3a, field(0x62, field(0x0a, Buffer.from(lengths))))
  return Buffer.concat([data, extra])
}

// One voice from the archive: 510 rows of 256 numbers, one row per length.
async function readStyle(name) {
  const file = await fs.open(join(folder(), styles.name))
  try {
    const { size } = await file.stat()
    const tail = Buffer.alloc(Math.min(size, 65536))
    await file.read(tail, 0, tail.length, size - tail.length)
    for (let at = tail.indexOf("PK\x01\x02", 0, "latin1"); at >= 0;) {
      const length = tail.readUInt16LE(at + 28)
      if (
        tail.toString("latin1", at + 46, at + 46 + length) ===
        name + ".npy"
      ) {
        const from = tail.readUInt32LE(at + 42)
        const data = Buffer.alloc(tail.readUInt32LE(at + 24) + 1024)
        await file.read(data, 0, data.length, from)
        const start = 30 + data.readUInt16LE(26) + data.readUInt16LE(28)
        const body = start + 10 + data.readUInt16LE(start + 8)
        const bytes = data.subarray(body, body + 510 * 256 * 4)
        return new Float32Array(new Uint8Array(bytes).buffer)
      }
      at = tail.indexOf("PK\x01\x02", at + 4, "latin1")
    }
    throw Error("That Kokoro voice is missing. Download the voices again.")
  } finally {
    await file.close()
  }
}

const rate = 24000
const frame = 600
async function synthesize(text, name, speed) {
  if (!(await installed()))
    throw Error("Kokoro isn’t downloaded yet. The user can get it in the app.")
  const { phonemize } = require("phonemizer")
  const ort = require("onnxruntime-node")
  const words = await sounds(readWords(text), name[0], phonemize)
  if (!words.length) throw Error("There is nothing to say.")
  const style = await readStyle(name)
  const session = await ort.InferenceSession.create(
    withLengths(await fs.readFile(join(folder(), model.name))),
    { logSeverityLevel: 3 }
  )
  const audio = []
  const times = []
  let length = 0
  for (const passage of passages(words)) {
    const ids = []
    passage.forEach((word, i) => {
      if (i) ids.push(vocabulary.get(" "))
      word.from = ids.length
      for (const symbol of word.sounds)
        if (vocabulary.has(symbol)) ids.push(vocabulary.get(symbol))
      word.to = ids.length
      if (vocabulary.has(word.pause)) ids.push(vocabulary.get(word.pause))
    })
    if (ids.length > 510) throw Error("One of the words is too long to say.")
    const row = Math.min(ids.length, 509) * 256
    const result = await session.run({
      tokens: new ort.Tensor(
        "int64",
        BigInt64Array.from([0, ...ids, 0], BigInt),
        [1, ids.length + 2]
      ),
      style: new ort.Tensor("float32", style.slice(row, row + 256), [1, 256]),
      speed: new ort.Tensor("float32", [speed], [1]),
    })
    const wave = result[session.outputNames[0]].data
    const held = Array.from(result[lengths].data, Number)
    const at = [0]
    for (const n of held) at.push(at.at(-1) + n * frame)
    // The first symbol is silence. Keep just enough for a soft start.
    const skip = Math.max(0, at[1] - 0.05 * rate)
    for (const word of passage)
      if (word.to > word.from)
        times.push({
          text: word.text,
          start: (length + at[word.from + 1] - skip) / rate,
          end: (length + at[word.to + 1] - skip) / rate,
        })
    const kept = wave.subarray(Math.round(skip))
    audio.push(kept)
    length += kept.length
  }
  return { audio, length, words: times }
}

function wav({ audio, length }) {
  const data = Buffer.alloc(44 + length * 2)
  data.write("RIFF")
  data.writeUInt32LE(36 + length * 2, 4)
  data.write("WAVEfmt ", 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write("data", 36)
  data.writeUInt32LE(length * 2, 40)
  let at = 44
  for (const part of audio)
    for (const sample of part)
      at = data.writeInt16LE(
        Math.round(Math.max(-1, Math.min(1, sample)) * 32767),
        at
      )
  return data
}

async function main([name, speed, file]) {
  let text = ""
  for await (const chunk of process.stdin.setEncoding("utf8")) text += chunk
  const sound = await synthesize(text, name, Number(speed))
  await fs.writeFile(file, wav(sound))
  process.stdout.write(JSON.stringify({ words: sound.words }))
}

module.exports = {
  folder,
  install,
  installed,
  passages,
  readWords,
  shareSounds,
  size: model.size + styles.size,
  sounds,
  speak,
  voices,
}
if (require.main === module)
  main(process.argv.slice(2)).then(
    () => process.exit(0),
    (error) => {
      console.error(error.message)
      process.exit(1)
    }
  )
