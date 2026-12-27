// Turns what is said in a clip into timed words. Parakeet (CC BY 4.0) runs on
// this Mac and writes down every "um", but it stretches each word until the next
// one starts, which hides the pauses. So the sound decides where a word begins
// and ends. `speech read` gives agents the words, pauses, filler and repeats.
const fs = require("node:fs/promises")
const { spawn } = require("node:child_process")
const { homedir, tmpdir } = require("node:os")
const { basename, join, relative, resolve, sep } = require("node:path")
const { createInterface } = require("node:readline")
const { atomic, directory, mediaName, videoAssets } = require("./projects.cjs")
const { complete, download } = require("./model-files.cjs")

const cli = join(__dirname, "node_modules/hyperframes/bin/hyperframes.mjs")
const release =
  "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/2bda32ec70b097a55adaa07d9a7173915b43cc78/"
// The files and the folder are the ones HyperFrames looks for.
const files = [
  {
    name: "tokens.txt",
    size: 93939,
    sha256: "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d",
  },
  {
    name: "joiner.int8.onnx",
    size: 6355277,
    sha256: "3164c13fc2821009440d20fcb5fdc78bff28b4db2f8d0f0b329101719c0948b3",
  },
  {
    name: "decoder.int8.onnx",
    size: 11845275,
    sha256: "179e50c43d1a9de79c8a24149a2f9bac6eb5981823f2a2ed88d655b24248db4e",
  },
  {
    name: "encoder.int8.onnx",
    size: 652184281,
    sha256: "acfc2b4456377e15d04f0243af540b7fe7c992f8d898d751cf134c3a55fd2247",
  },
]
const place = "parakeet/parakeet-tdt-0.6b-v3-int8"
const shared = join(homedir(), ".cache/hyperframes")
const folder = () => join(process.env.HYPERFRAMES_CACHE_DIR || shared, place)
const installed = () => complete(folder(), files)
async function install({ signal, progress, from = release } = {}) {
  const dir = folder()
  // HyperFrames may have fetched the same files already. A copy on the same
  // disk takes no space.
  const other = join(shared, place)
  if (dir !== other && (await complete(other, files))) {
    await fs.mkdir(dir, { recursive: true })
    for (const { name } of files)
      await fs.copyFile(
        join(other, name),
        join(dir, name),
        fs.constants.COPYFILE_FICLONE
      )
  }
  await download({ dir, from, files, signal, progress })
  // The app has its own copy of the engine. From source, this fetches it.
  await run(["models", "install", "parakeet", "--json"], { signal })
}

const round = (n) => Number(n.toFixed(3))
const env = () => ({
  ...process.env,
  ELECTRON_RUN_AS_NODE: "1",
  HYPERFRAMES_NO_TELEMETRY: "1",
  DO_NOT_TRACK: "1",
  PATH: process.env.PATH + ":/opt/homebrew/bin:/usr/local/bin",
})

// The loudness of every 10 ms, in decibels.
const step = 0.01
async function loudness(file, signal) {
  const rate = 16000
  const size = rate * step
  const child = spawn(
    process.env.HYPERFRAMES_FFMPEG_PATH || "ffmpeg",
    ["-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe", "-i", file]
      // Keep the clip's own clock when its sound starts late, and leave out
      // rumble and hiss, which are not speech.
      .concat("-vn", "-af", "aresample=async=1:first_pts=0,highpass=f=90")
      .concat("-ac", "1", "-ar", String(rate), "-f", "s16le", "pipe:1"),
    { env: env(), signal, stdio: ["ignore", "pipe", "ignore"] }
  )
  const failed = new Promise((_, fail) => child.on("error", fail))
  const closed = new Promise((done) => child.on("close", done))
  const levels = []
  let sum = 0
  let count = 0
  let odd = null
  const read = (async () => {
    for await (let chunk of child.stdout) {
      if (odd) chunk = Buffer.concat([odd, chunk])
      const even = chunk.length - (chunk.length % 2)
      odd = even < chunk.length ? chunk.subarray(even) : null
      for (let i = 0; i < even; i += 2) {
        const sample = chunk.readInt16LE(i) / 32768
        sum += sample * sample
        if (++count === size) {
          levels.push(Math.max(-80, 10 * Math.log10(sum / size + 1e-12)))
          sum = count = 0
        }
      }
    }
    return closed
  })()
  if ((await Promise.race([read, failed])) !== 0)
    throw Error("Couldn’t read the sound of this clip.")
  return levels
}
// Quiet is relative: a fan, a street or another microphone changes what silence
// sounds like, so each moment is compared with the ten seconds around it.
function silences(levels, shortest = 0.16) {
  const block = 100
  const limits = []
  for (let at = 0; at < levels.length; at += block) {
    const near = levels
      .slice(Math.max(0, at - 4.5 * block), at + 5.5 * block)
      .sort((a, b) => a - b)
    const floor = near[Math.floor(near.length * 0.08)]
    const voice = near[Math.floor(near.length * 0.9)]
    // Without a clear difference there is no pause to find.
    limits.push(voice - floor < 9 ? -Infinity : floor + (voice - floor) * 0.3)
  }
  const found = []
  let from = null
  let loud = 0
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && levels[i] < limits[Math.floor(i / block)]
    if (quiet) {
      from ??= i
      loud = 0
    } else if (from !== null && (++loud > 2 || i === levels.length)) {
      // A click of 20 ms doesn't end a pause.
      const to = i - loud + 1
      if ((to - from) * step >= shortest)
        found.push({ start: round(from * step), end: round(to * step) })
      from = null
      loud = 0
    }
  }
  return found
}
// Move the edges of the words to the edges of the sound.
const shortest = 0.06
function settle(words, quiet) {
  const done = []
  let pulled = null
  for (const word of words) {
    const last = done.at(-1)
    let start = Math.max(pulled ?? word.start, last?.end ?? 0)
    let end = Math.max(word.end, start + shortest)
    pulled = null
    const before = quiet.find((q) => q.start <= start + 0.02 && q.end > start)
    if (before && before.end - start > 0.6 && last) {
      // Too far from the next sound to be part of it. It was said at the end of
      // the last one, so the two words share that.
      end = Math.max(before.start, last.start + 2 * shortest)
      start = Math.max(end - 0.16, (last.start + end) / 2)
      last.end = round(Math.min(last.end, start))
      done.push({ ...word, start: round(start), end: round(end) })
      continue
    }
    if (before) {
      // The model often places a word just before its sound.
      const length = Math.min(end - start, 0.4)
      start = before.end
      end = Math.max(end, start + (end <= before.end ? length : shortest))
    }
    const after = quiet.find(
      (q) =>
        q.start > start + 0.02 &&
        q.start < end &&
        // A short silence inside a word is a consonant, as in "October".
        (q.end >= end - 0.03 || q.end - q.start >= 0.4)
    )
    if (after) {
      if (after.end < end) pulled = after.end
      end = Math.max(after.start, start + shortest)
    }
    done.push({ ...word, start: round(start), end: round(end) })
  }
  return done
}

async function run(args, { signal, onLine } = {}) {
  const child = spawn(process.execPath, [cli, ...args], {
    signal,
    timeout: 1800000,
    stdio: ["ignore", "pipe", "pipe"],
    env: env(),
  })
  let out = ""
  let last = ""
  child.stdout.on("data", (chunk) => (out += chunk))
  createInterface({ input: child.stderr }).on("line", (line) => {
    if (line.trim() && !line.startsWith("{")) last = line.trim()
    onLine?.(line)
  })
  const code = await new Promise((done, fail) => {
    child.on("error", fail)
    child.on("close", done)
  })
  if (code !== 0) {
    let message = last
    try {
      message = JSON.parse(out.trim().split("\n").at(-1)).error || last
    } catch {
      /* The last line says more than nothing. */
    }
    throw Error(message || "Transcription stopped.")
  }
}
const missing =
  "The speech model isn’t on this Mac yet. It is a free 670 MB download that then works offline. Ask the user to open the clip under Media and choose Transcribe locally, or run `speech get` if they agree."
async function listen(file, { signal } = {}) {
  const dir = await fs.mkdtemp(join(tmpdir(), "chop-speech-"))
  try {
    const [, levels] = await Promise.all([
      run(
        ["transcribe", file, "--dir", dir, "--json", "--engine", "parakeet"],
        {
          signal,
        }
      ),
      loudness(file, signal),
    ])
    const heard = JSON.parse(
      await fs.readFile(join(dir, "transcript.json"), "utf8")
    )
    if (!heard.length) throw Error("No speech detected.")
    return settle(heard, silences(levels))
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

async function transcript(record, media, signal, progress) {
  if (
    !mediaName.test(media) ||
    !videoAssets(record.video).some((a) => a.media === media && !a.reference)
  )
    throw Error("Select a source clip.")
  const saved = join(
    await directory(join(record.dir, "Transcripts")),
    media + ".json"
  )
  if ((await fs.lstat(saved).catch(() => null))?.isFile())
    return JSON.parse(await fs.readFile(saved, "utf8"))
  if (!(await installed())) {
    let last
    await install({
      signal,
      progress(done, total) {
        const percent = Math.floor((done / total) * 100)
        if (percent !== last) progress((last = percent))
      },
    })
    progress(null)
  }
  const words = await listen(join(record.dir, "assets", media), { signal })
  await atomic(saved, words)
  return words
}

const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "")
const filler = /^(?:u+h+m*|u+m+|e+r+m*|h+m+|m{2,}|ä+h+m*|e+u+h+|e+h+m+)$/
// A line someone started again is said twice in a row, word for word.
function repeats(words) {
  const said = words
    .map((word, at) => ({ at, text: plain(word.text) }))
    .filter((w) => w.text && !filler.test(w.text))
  const found = []
  for (let i = 0; i < said.length; i++)
    for (let n = Math.min(12, Math.floor((said.length - i) / 2)); n; n--) {
      const same = Array.from({ length: n }).every(
        (_, k) => said[i + k].text === said[i + n + k].text
      )
      if (!same) continue
      const to = said[i + n].at
      found.push({
        text: words
          .slice(said[i].at, to)
          .map((w) => w.text)
          .join(" "),
        start: words[said[i].at].start,
        end: words[to].start,
      })
      i += n - 1
      break
    }
  return found
}
function study(words, shortest = 0.5) {
  const pauses = []
  words.forEach((word, i) => {
    const next = words[i + 1]
    if (next && next.start - word.end >= shortest)
      pauses.push({ after: word.text, start: word.end, end: next.start })
  })
  return {
    pauses,
    fillers: words.filter((w) => filler.test(plain(w.text))),
    repeats: repeats(words),
  }
}
// The model sometimes leaves out an "uh" and shows a pause in its place. Find
// the sounds between two words that no word covers.
function unheard(words, quiet, shortest = 0.15) {
  const found = []
  words.slice(0, -1).forEach((word, i) => {
    const next = words[i + 1]
    if (next.start - word.end < shortest) return
    let from = word.end
    const inside = quiet.filter((q) => q.end > word.end && q.start < next.start)
    for (const q of [...inside, { start: next.start, end: next.start }]) {
      const to = Math.min(q.start, next.start)
      // Next to a word, a short sound is the rest of that word.
      const alone = from > word.end && to < next.start
      if (to - from >= (alone ? shortest : 2 * shortest))
        found.push({ after: word.text, start: round(from), end: round(to) })
      from = Math.max(from, q.end)
    }
  })
  return found
}
function lines(words) {
  const groups = []
  for (const word of words) {
    const last = groups.at(-1)
    if (
      !last ||
      last.length >= 24 ||
      word.start - last.at(-1).end >= 0.5 ||
      /[.!?]$/.test(last.at(-1).text)
    )
      groups.push([word])
    else last.push(word)
  }
  return groups
}
function describe(words, path, saved, sounds = []) {
  const { pauses, fillers, repeats } = study(words)
  const t = (n) => n.toFixed(2)
  const list = (title, items, line) =>
    items.length
      ? [`${title}:`, ...items.map((item) => "- " + line(item))]
      : [`${title}: none.`]
  return [
    `${words.length} words in ${path}, all in seconds of that file. Every word with its start and end is in ${saved}.`,
    "",
    ...lines(words).map(
      (g) =>
        `${t(g[0].start)}–${t(g.at(-1).end)}  ${g.map((w) => w.text).join(" ")}`
    ),
    "",
    ...list(
      "Pauses of half a second or more",
      pauses,
      (p) =>
        `${t(p.start)}–${t(p.end)} (${(p.end - p.start).toFixed(1)}s) after “${p.after}”`
    ),
    ...list(
      "Filler words",
      fillers,
      (w) => `${t(w.start)}–${t(w.end)} “${w.text}”`
    ),
    ...(sounds.length
      ? list(
          "Sounds with no word, often an “uh” the transcript left out, or a breath or a laugh. The pauses above can contain them. Cut them when you remove filler words",
          sounds,
          (s) => `${t(s.start)}–${t(s.end)} after “${s.after}”`
        )
      : []),
    ...list(
      "Said twice in a row. Keep the last one, unless it is meant",
      repeats,
      (r) => `${t(r.start)}–${t(r.end)} “${r.text}”`
    ),
  ].join("\n")
}
async function read(dir, media, { signal, again } = {}) {
  const root = await fs.realpath(dir)
  const file = await fs.realpath(resolve(root, String(media))).catch(() => "")
  if (!file.startsWith(root + sep))
    throw Error(
      `Can’t find ${media} in this video's folder. Give a path such as assets/clip.mp4.`
    )
  const path = relative(root, file).split(sep).join("/")
  const saved = "Transcripts/" + basename(file) + ".json"
  await directory(join(root, "Transcripts"))
  let words =
    !again &&
    (await fs.readFile(join(root, saved), "utf8").then(JSON.parse, () => null))
  if (!words) {
    if (!(await installed())) throw Error(missing)
    words = await listen(file, { signal })
    await atomic(join(root, saved), words)
  }
  // Shorter silences than between words: an "uh" sits close to both of them.
  // The words are worth having even when the sound can't be measured.
  const levels = await loudness(file, signal).catch((error) => {
    if (signal?.aborted) throw error
    return []
  })
  const sounds = levels.length ? unheard(words, silences(levels, 0.05)) : []
  return describe(words, path, saved, sounds)
}

const usage = `speech read CLIP [--video FOLDER] [--again]
speech get

"read" writes down what is said in a clip or recording, with the time of every word, and lists the pauses, filler words and repeated lines. English and 24 other European languages. The words are saved in Transcripts/.
"get" downloads the speech model once (670 MB).`
async function command(args) {
  const [action, media, ...rest] = args
  if (action === "get") {
    await install()
    return "The speech model is ready."
  }
  if (action !== "read" || !media) return usage
  const options = {}
  for (let i = 0; i < rest.length; i++)
    if (rest[i] === "--again") options.again = true
    else if (rest[i] === "--video" && rest[i + 1]) options.video = rest[++i]
    else throw Error(`Unknown option ${rest[i]}.\n${usage}`)
  return read(resolve(options.video || "."), media, options)
}

module.exports = {
  command,
  describe,
  install,
  installed,
  loudness,
  read,
  settle,
  silences,
  study,
  transcript,
  unheard,
}
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
