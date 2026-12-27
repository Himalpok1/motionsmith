// Cuts pictures to music. `beats find` works out where the beats, bars and loud
// parts of a song are. `beats cut` lays clips and photos on them: calm parts get
// long shots, loud parts get short ones, and every cut lands on a beat.
const { promises: fs } = require("node:fs")
const { execFile } = require("node:child_process")
const { join, relative, resolve, sep } = require("node:path")
const { promisify } = require("node:util")
const { atomic, directory } = require("./projects.cjs")
const { kit } = require("./studio.cjs")
const { open, save, cut: without, escape, round } = require("./effects.cjs")

const run = promisify(execFile)
const cli = join(__dirname, "node_modules/hyperframes/bin/hyperframes.mjs")
const file = "edit/beats.json"
const engine = "edit/lib/cuts.js"
const rate = 11025
const paces = ["calm", "steady", "fast"]

const tool = (name) =>
  process.env[`HYPERFRAMES_${name.toUpperCase()}_PATH`] || name
async function local(dir, path) {
  const root = await fs.realpath(dir)
  const real = await fs.realpath(resolve(root, String(path))).catch(() => "")
  if (!real.startsWith(root + sep))
    throw Error(
      `Can’t find ${path} in this video's folder. Give a path such as assets/song.mp3.`
    )
  return { real, path: relative(root, real).split(sep).join("/") }
}
// Browsers can't show the photos an iPhone takes. Use a copy they can.
async function shown(dir, found) {
  if (!/\.hei[cf]$/i.test(found.path)) return found
  const name = found.path
    .split("/")
    .at(-1)
    .replace(/\.hei[cf]$/i, ".jpg")
  const path = "edit/photos/" + name
  await fs.mkdir(join(dir, "edit/photos"), { recursive: true })
  const real = join(dir, path)
  await run(
    "/usr/bin/sips",
    ["-s", "format", "jpeg", "-s", "formatOptions", "90", found.real].concat([
      "--out",
      real,
    ]),
    { timeout: 60000 }
  ).catch(() => {
    throw Error(`Couldn’t read the photo ${found.path}.`)
  })
  return { real, path }
}
async function probe(real) {
  const { stdout } = await run(
    tool("ffprobe"),
    "-v error -show_entries stream=codec_type,width,height,duration:stream_disposition=attached_pic:format=duration -of json"
      .split(" ")
      .concat(real),
    { timeout: 30000 }
  ).catch(() => ({ stdout: "{}" }))
  const { streams = [], format = {} } = JSON.parse(stdout)
  const picture = streams.find(
    (s) => s.codec_type === "video" && !s.disposition?.attached_pic
  )
  return {
    sound: streams.some((s) => s.codec_type === "audio"),
    picture: !!picture,
    duration: Number(picture?.duration) || Number(format.duration) || 0,
    length: Number(format.duration) || 0,
  }
}

// ---- Listening -------------------------------------------------------------

const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1)
const quantile = (list, q) =>
  [...list].sort((a, b) => a - b)[
    Math.min(list.length - 1, Math.floor(q * list.length))
  ] ?? 0

// How loud and how deep each beat is, and how much the harmony changes on it.
function listen(samples, times, end) {
  let low = 0
  const deep = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    low += 0.08 * (samples[i] / 32768 - low)
    deep[i] = low
  }
  const power = (data, from, to, scale) => {
    let sum = 0
    const a = Math.max(0, Math.round(from * rate))
    const b = Math.min(data.length, Math.round(to * rate))
    for (let i = a; i < b; i++) sum += (data[i] * scale) ** 2
    return Math.sqrt(sum / Math.max(1, b - a))
  }
  // Two octaves of notes, which is enough to hear a chord or bass note change.
  const notes = Array.from({ length: 24 }, (_, n) => 65.41 * 2 ** (n / 12))
  const tones = (from, to) => {
    const a = Math.round(from * rate)
    const b = Math.min(samples.length, Math.round(to * rate))
    const found = notes.map((hz) => {
      const k = 2 * Math.cos((2 * Math.PI * hz) / rate)
      let s1 = 0,
        s2 = 0
      for (let i = a; i < b; i++) {
        const s0 = samples[i] / 32768 + k * s1 - s2
        s2 = s1
        s1 = s0
      }
      return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2))
    })
    const size = Math.hypot(...found) || 1
    return found.map((v) => v / size)
  }
  let before
  return times.map((at, i) => {
    const next = times[i + 1] ?? Math.min(end, at + 0.5)
    // Skip the drum itself. The note is clearer just after it.
    const now = tones(at + (next - at) * 0.25, next)
    const change = before
      ? 1 - now.reduce((sum, v, n) => sum + v * before[n], 0)
      : 0
    before = now
    return {
      at,
      loud: power(samples, at, next, 1 / 32768),
      kick: power(deep, at, at + 0.1, 1),
      change,
    }
  })
}
// Most songs count to four. The first beat of a bar is where chords change and
// the bass lands.
function firstOfBar(beats) {
  const kick = mean(beats.map((b) => b.kick)) || 1
  const change = mean(beats.map((b) => b.change)) || 1
  const scores = [0, 1, 2, 3].map((phase) => {
    const own = beats.filter((_, i) => i % 4 === phase)
    return (
      mean(own.map((b) => b.change)) / change +
      0.5 * (mean(own.map((b) => b.kick)) / kick)
    )
  })
  return scores.indexOf(Math.max(...scores))
}
function sections(bars, end) {
  const loudest = quantile(
    bars.map((b) => b.loud),
    0.9
  )
  const level = (v) =>
    v > loudest * 0.8 ? "loud" : v > loudest * 0.5 ? "medium" : "quiet"
  const list = []
  bars.forEach((bar, i) => {
    // One bar that differs from both neighbours is a fill, not a new part.
    const near = bars.slice(Math.max(0, i - 1), i + 2).map((b) => b.loud)
    const name = level(quantile(near, 0.5))
    if (list.at(-1)?.level !== name) list.push({ start: bar.at, level: name })
  })
  return list.map((s, i) => ({ ...s, end: round(list[i + 1]?.start ?? end) }))
}

async function find(dir, song, { signal } = {}) {
  const { real, path } = await local(dir, song)
  const info = await probe(real)
  if (!info.sound) throw Error(`${path} has no sound.`)
  if (info.length > 900) throw Error("Use a song shorter than 15 minutes.")
  const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1" }
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = "1"
  const [found, sound] = await Promise.all([
    run(process.execPath, [cli, "beats", real, "--json"], {
      env,
      signal,
      timeout: 180000,
      maxBuffer: 16 * 1024 * 1024,
    }).catch((error) => error),
    run(
      tool("ffmpeg"),
      ["-v", "error", "-nostdin", "-i", real, "-ac", "1", "-ar", String(rate)]
        // Sound that has a cover picture still has only one sound stream.
        .concat(["-vn", "-f", "s16le", "-"]),
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, signal }
    ),
  ])
  if (signal?.aborted) throw signal.reason
  const text = String(found.stdout ?? "")
  let data
  try {
    data = JSON.parse(text.slice(text.search(/^\{\s*$/m)))
  } catch {}
  const times = (data?.beatTimes ?? []).filter((t) => t < info.length)
  if (times.length < 8)
    throw Error(
      `${path} has no clear beat. Use a song with drums or a steady rhythm.`
    )
  const { buffer, byteOffset, length } = Buffer.from(sound.stdout)
  const samples = new Int16Array(
    buffer.slice(byteOffset, byteOffset + (length & ~1))
  )
  const beats = listen(samples, times, info.length)
  const phase = firstOfBar(beats)
  const bars = beats
    .map((beat, i) => ({ ...beat, index: i }))
    .filter((_, i) => i % 4 === phase)
    .map((bar) => ({
      at: bar.at,
      loud: mean(beats.slice(bar.index, bar.index + 4).map((b) => b.loud)),
    }))
  const parts = sections(bars, info.length)
  // Where the song opens up: the biggest step from a quieter part to a loud one.
  const steps = bars
    .map((bar, i) => ({
      at: bar.at,
      up:
        i > 1
          ? bar.loud /
            (mean(bars.slice(Math.max(0, i - 4), i).map((b) => b.loud)) || 1)
          : 0,
    }))
    .filter((s) => parts.some((p) => p.start === s.at && p.level === "loud"))
  const biggest = Math.max(0, ...steps.map((s) => s.up))
  const result = {
    song: path,
    duration: round(info.length),
    bpm: Math.round(data.bpm),
    // Choruses are often equally loud. The first one is the surprise.
    lift: steps.find((s) => s.up > 1.25 && s.up > biggest * 0.8)?.at ?? null,
    parts,
    bars: bars.map((b) => b.at),
    beats: times,
  }
  await directory(join(dir, "edit"))
  await atomic(join(dir, file), result)
  return result
}
const clock = (t) =>
  Math.floor(t / 60) + ":" + (t % 60).toFixed(1).padStart(4, "0")
const describe = (r) =>
  [
    `${r.song} is ${clock(r.duration)} long at ${r.bpm} beats a minute. A bar of four beats lasts ${round((60 / r.bpm) * 4)}s.`,
    r.lift === null
      ? "It has no single big lift."
      : `It opens up at ${r.lift}s, which is the best place for the main moment.`,
    "Parts of the song:",
    ...r.parts.map((p) => `- ${p.start}s to ${p.end}s: ${p.level}`),
    `Every beat and bar, in seconds of the song, is in ${file}.`,
  ].join("\n")

// ---- Cutting ---------------------------------------------------------------

// Choose the stretch of the song: the lift comes about a third of the way in.
function stretch(song, length, from) {
  const last = song.bars.at(-1)
  const bar = (at) =>
    song.bars.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a))
  const room = song.duration - length
  const start =
    from !== undefined
      ? bar(from)
      : room <= song.bars[0]
        ? song.bars[0]
        : bar(Math.min(room, Math.max(0, (song.lift ?? 0) - length * 0.35)))
  // End on a bar, so the last picture closes with the music.
  const ends = song.bars.filter((b) => b > start + 1)
  if (last !== undefined && song.duration - last > 1) ends.push(song.duration)
  const wanted = Math.min(start + length, song.duration)
  const fits = ends.filter((b) => b <= wanted + 0.05)
  return { start, end: fits.at(-1) ?? wanted }
}
// How many beats a picture stays, by how loud the music is.
const stays = {
  calm: { quiet: 8, medium: 8, loud: 4 },
  steady: { quiet: 4, medium: 4, loud: 2 },
  fast: { quiet: 4, medium: 2, loud: 1 },
}
function slots(song, { start, end }, pace) {
  const beats = song.beats.filter((b) => b >= start - 0.001 && b < end - 0.2)
  const list = []
  for (let i = 0; i < beats.length;) {
    const at = beats[i]
    const part = song.parts.findLast((p) => p.start <= at + 0.01)
    const level = part?.level ?? "medium"
    let count = stays[pace][level]
    // Never hold a picture across the lift.
    const lift = beats.findIndex((b) => b === song.lift)
    if (lift > i && lift < i + count) count = lift - i
    const next = beats[i + count] ?? end
    list.push({
      from: at,
      to: next,
      level,
      hits:
        level === "loud"
          ? beats.slice(i + 1, i + count).map((b) => b - at)
          : [],
    })
    i += count
  }
  // A last picture shorter than a second would only flash.
  if (list.length > 1 && list.at(-1).to - list.at(-1).from < 0.9)
    list.at(-2).to = list.pop().to
  return list
}

async function cut(
  dir,
  { song: name, media = [], length, from, pace, signal } = {}
) {
  if (!name) throw Error("Give the song, such as assets/song.mp3.")
  if (pace !== undefined && !paces.includes(pace))
    throw Error(`Choose a pace: ${paces.join(", ")}.`)
  if (length !== undefined && !(length >= 4 && length <= 600))
    throw Error("Choose a length from 4 to 600 seconds.")
  if (from !== undefined && !(from >= 0))
    throw Error("Choose a start from 0 up.")
  if (!media.length)
    throw Error("Give the clips and photos to use, in the order you want them.")
  const files = await Promise.all(
    media.map(async (item) => {
      const { real, path } = await shown(dir, await local(dir, item))
      const info = await probe(real)
      if (!info.picture) throw Error(`${path} is not a video or a picture.`)
      const still = /\.(png|jpe?g|webp|avif|gif)$/i.test(path)
      if (!still && info.duration < 0.5)
        throw Error(`${path} is too short to use.`)
      return { path, still, duration: info.duration, used: 0 }
    })
  )
  const song = await find(dir, name, { signal })
  const window = stretch(song, length ?? 20, from)
  // Without a pace, slow down until no picture has to come back too often.
  const room = files.reduce(
    (sum, f) =>
      sum + (f.still ? 1.5 : Math.min(6, Math.max(1, f.duration / 2))),
    0
  )
  const speeds = pace ? [pace] : ["fast", "steady", "calm"]
  const chosen =
    speeds.find((p) => slots(song, window, p).length <= room) ?? speeds.at(-1)
  const list = slots(song, window, chosen)

  const count = files.map(
    (_, n) => list.filter((_, i) => i % files.length === n).length
  )
  const total = round(window.end - window.start)
  let last
  const cuts = list.map((slot, i) => {
    const source = files[i % files.length]
    const start = round(slot.from - window.start)
    const duration = round(Math.min(slot.to, window.end) - slot.from)
    let at = 0
    if (!source.still) {
      // Spread the moments over the clip instead of always using its start.
      const share = count[i % files.length]
      const free = Math.max(0, source.duration - duration - 0.1)
      at = round(share < 2 ? free * 0.3 : (free * source.used) / (share - 1))
      source.used++
    }
    // A clip that is too short keeps its last frame, which looks like a fault.
    const short = !source.still && source.duration - at < duration - 0.05
    last = {
      id: `cut-${i + 1}`,
      ...source,
      start,
      duration,
      at,
      short,
      level: slot.level,
      hits: slot.hits.map((h) => round(h)),
      lift: slot.from === song.lift,
    }
    return last
  })

  const stageFile = await open(dir)
  const { stage, all, clips } = stageFile
  const old = all.filter(
    (el) => "data-cut" in el.attrs || el.attrs.id === "song"
  )
  const taken = all.filter((el) => !old.includes(el)).map((el) => el.attrs.id)
  const clash = cuts.find((c) => taken.includes(c.id))
  if (clash)
    throw Error(`${clash.id} is already used by something else in the video.`)
  await fs.mkdir(join(dir, "edit/lib"), { recursive: true })
  await fs.copyFile(join(kit, "lib/cuts.js"), join(dir, engine))

  const pad = "\n      "
  const style = `style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover"`
  const elements = cuts.map((c, i) => {
    const common = [
      `id="${c.id}"`,
      `class="clip"`,
      `data-cut="${c.lift ? "lift" : c.level}"`,
      ...(c.hits.length ? [`data-hits="${c.hits.join(" ")}"`] : []),
      `src="${escape(encodeURI(c.path))}"`,
      `data-start="${c.start}"`,
      `data-duration="${c.duration}"`,
      ...(c.still ? [] : [`data-media-start="${c.at}"`]),
      `data-track-index="${i % 2}"`,
    ].join(" ")
    return (
      pad +
      (c.still
        ? `<img ${common} alt="" ${style}>`
        : `<video ${common} muted playsinline ${style}></video>`)
    )
  })
  const tail = window.end < song.duration - 0.2
  elements.push(
    `${pad}<audio id="song" src="${escape(encodeURI(song.song))}" data-start="0" data-duration="${total}" data-media-start="${round(window.start)}" data-track-index="30" data-volume="0.9"${tail ? ` data-fade-out="0.6"` : ""}${window.start > song.bars[0] ? ` data-fade-in="0.05"` : ""}></audio>`
  )
  const rest = clips.filter((c) => !old.some((el) => el.node === c.node))
  const end = Math.max(total, ...rest.map((c) => round(c.start + c.length)))
  const spot = stage.at.startTag.endOffset
  let html = stageFile.html
  // The new pictures go first, so titles and effects stay above them.
  const marker = "<!--cuts-->"
  html = html.slice(0, spot) + marker + html.slice(spot)
  html = without(
    html,
    old.map(({ at }) => ({
      startOffset:
        at.startOffset + (at.startOffset >= spot ? marker.length : 0),
      endOffset: at.endOffset + (at.endOffset > spot ? marker.length : 0),
    }))
  )
  html = html.replace(marker, () => elements.join(""))
  const tag = html.slice(stage.at.startTag.startOffset, spot)
  html = html.replace(tag, () =>
    tag.replace(/data-duration="[^"]*"/, `data-duration="${end}"`)
  )
  if (!all.some((el) => el.tag === "script" && el.attrs.src === engine)) {
    const at = html.search(/[ \t]*<\/body>/i)
    const place = at < 0 ? html.length : at
    html =
      html.slice(0, place) +
      (/\n[ \t]*$|^$/.test(html.slice(0, place)) ? "" : "\n") +
      (/__timelines/.test(html)
        ? ""
        : "    <script>window.__timelines = window.__timelines || {}</script>\n") +
      `    <script src="${engine}"></script>\n` +
      html.slice(place)
  }
  await save(stageFile.file, stageFile.html, html)
  return { song, cuts, total, start: window.start, pace: chosen }
}

function report({ song, cuts, total, start, pace }) {
  const beats = song.beats
    .filter((b) => b >= start - 0.001 && b < start + total)
    .map((b) => round(b - start))
  const bars = song.bars
    .filter((b) => b >= start - 0.001 && b < start + total)
    .map((b) => round(b - start))
  const short = cuts.filter((c) => c.short)
  return [
    `Cut ${cuts.length} pictures to ${song.song}, at a ${pace} pace. The video is ${total}s long and uses the song from ${round(start)}s.`,
    ...cuts.map(
      (c) =>
        `- ${c.id}: ${c.start}s to ${round(c.start + c.duration)}s, ${c.path}` +
        (c.still ? "" : ` from ${c.at}s`) +
        (c.lift
          ? ", where the song opens up"
          : c.level === "loud"
            ? ", loud"
            : "")
    ),
    `Bars start at ${bars.join(", ")}. Beats are ${round(60 / song.bpm)}s apart${beats.length <= 48 ? `: ${beats.join(", ")}` : ""}. Start titles on one of these.`,
    short.length &&
      `${short.map((c) => c.id).join(" and ")} ${short.length === 1 ? "is" : "are"} longer than the clip. Use another picture there.`,
    "Look at a frame of every cut. To show a better moment of a clip, change its data-media-start and nothing else.",
  ]
    .filter(Boolean)
    .join("\n")
}

const usage = `beats find SONG [--video FOLDER]
beats cut SONG CLIP_OR_PHOTO... [--length SECONDS] [--from SECONDS] [--pace calm|steady|fast] [--video FOLDER]

"find" lists the tempo, loud and quiet parts of a song, and writes every beat to ${file}.
"cut" puts the clips and photos in the video in that order, repeating them if needed, with every cut on a beat. Running it again replaces the last one and keeps everything else.`

async function command(args) {
  const [action, song, ...rest] = args
  if (!["find", "cut"].includes(action) || !song) return usage
  const options = { song, media: [] }
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i].match(/^--(.+)$/)?.[1]
    if (!flag) options.media.push(rest[i])
    else if (
      ["length", "from", "pace", "video"].includes(flag) &&
      rest[i + 1] !== undefined
    )
      options[flag] = rest[++i]
    else throw Error(`Unknown option ${rest[i]}.\n${usage}`)
  }
  for (const key of ["length", "from"])
    if (options[key] !== undefined) options[key] = Number(options[key])
  const dir = resolve(options.video || ".")
  return action === "find"
    ? describe(await find(dir, song))
    : report(await cut(dir, options))
}

module.exports = { command, cut, describe, find, report }
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
