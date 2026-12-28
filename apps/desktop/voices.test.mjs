import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { createServer } from "node:http"
import { execFileSync } from "node:child_process"
import { existsSync, promises as fs } from "node:fs"
import { dirname, join } from "node:path"
import { tmpdir } from "node:os"
import cloud from "./voice-cloud.cjs"
import kokoro from "./kokoro.cjs"
import models from "./voice-models.cjs"
import storyboards from "./storyboard.cjs"
import voice from "./voice.cjs"

// Tests give the same result whichever models this Mac has. The ones that need
// a model look for it here.
const real = models.root()
process.env.MOTIONSMITH_VOICES = join(tmpdir(), "no-voices-here")
const vault = {
  encrypt: async (text) => Buffer.from(text).toString("base64url"),
  decrypt: async (text) => Buffer.from(text, "base64url").toString(),
}
async function temp(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), "voices-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return dir
}
function use(t, root) {
  const before = process.env.MOTIONSMITH_VOICES
  process.env.MOTIONSMITH_VOICES = root
  t.after(() => (process.env.MOTIONSMITH_VOICES = before))
}
async function listen(t, answer) {
  const requests = []
  const http = createServer(async (req, res) => {
    let body = ""
    for await (const chunk of req) body += chunk
    const request = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: body && JSON.parse(body),
    }
    requests.push(request)
    answer(request, res)
  })
  await new Promise((done) => http.listen(0, "127.0.0.1", done))
  t.after(() => {
    http.closeAllConnections()
    http.close()
  })
  return { requests, base: "http://127.0.0.1:" + http.address().port }
}
// A tone, so that nothing mistakes it for silence.
const tone = (seconds, rate) => {
  const audio = new Float32Array(Math.round(seconds * rate))
  audio.forEach((_, i) => (audio[i] = 0.3 * Math.sin(i / 9)))
  return kokoro.wav({ audio: [audio], length: audio.length, rate })
}
async function boardFolder(t, data) {
  const dir = await temp(t)
  await fs.mkdir(join(dir, "edit"))
  await fs.writeFile(join(dir, "edit/storyboard.json"), JSON.stringify(data))
  return dir
}

test("a name is said as written down, and keeps its spelling", () => {
  const rules = [
    { word: "Kyiv", say: "Keev" },
    { word: "Hugging Face", say: "hugging face dot co" },
    { word: "SQL", say: "sequel" },
    { word: "", say: "nothing" },
    { word: "half", say: "" },
  ]
  const { spoken, groups } = voice.pronounce(
    "(Kyiv’s team) likes hugging face, SQL and half.",
    rules
  )
  assert.equal(
    spoken,
    "(Keev’s team) likes hugging face dot co, sequel and half."
  )
  const words = voice.estimateWords(spoken, 0, 5)
  const written = voice.writtenWords(spoken, groups, words)
  assert.deepEqual(
    written.map((w) => w.text),
    ["(Kyiv’s", "team)", "likes", "hugging", "face,", "SQL", "and", "half."]
  )
  assert.equal(written[0].start, words[0].start)
  assert.equal(written.at(-1).end, words.at(-1).end)
  written.reduce((at, w) => {
    assert.ok(w.start >= at - 0.011 && w.end > w.start)
    return w.start
  }, 0)
  assert.deepEqual(voice.pronounce("Nothing here", rules), {
    spoken: "Nothing here",
  })
})

test("times that were heard land on the words of the script", () => {
  const heard = "It costs five dollars a month in twenty twenty-six now"
    .split(" ")
    .map((text, i) => ({ text, start: i / 2, end: i / 2 + 0.4 }))
  const words = voice.fitWords(
    "It costs $5 a month in 2026 — now!",
    heard,
    0,
    5
  )
  assert.deepEqual(
    words.map((w) => w.text),
    ["It", "costs", "$5", "a", "month", "in", "2026", "now!"]
  )
  assert.equal(words[3].start, 2)
  assert.equal(words.at(-1).start, 4.5)
  assert.ok(words[2].start >= words[1].end && words[2].end <= words[3].start)
  assert.ok(words[6].start >= words[5].end && words[6].end <= words[7].start)
  // Something else was said, so the times mean nothing.
  assert.equal(
    voice.fitWords("Completely different sentence altogether", heard, 0, 5),
    undefined
  )
  assert.equal(voice.fitWords("Hello", [], 0, 1), undefined)
})

test("directions to a voice are not words on screen", () => {
  const text = "[calm] Hi there."
  const at = [...text].map((_, i) => i / 10)
  assert.deepEqual(
    cloud
      .lettersToWords({
        characters: [...text],
        character_start_times_seconds: at,
        character_end_times_seconds: at.map((n) => n + 0.1),
      })
      .map((w) => [w.text, w.start]),
    [
      ["Hi", 0.7],
      ["there.", 1],
    ]
  )
  assert.equal(cloud.lettersToWords(undefined), undefined)
})

test("older recordings and approvals stay valid", () => {
  const george = { id: "kokoro/bm_george" }
  const old = createHash("sha256")
    .update(JSON.stringify(["kokoro/bm_george", 1, "Hello there"]))
    .digest("hex")
    .slice(0, 8)
  assert.equal(voice.recordingName(george, 1, " Hello  there"), old)
  // Choices this voice can't follow don't record the line again.
  assert.equal(
    voice.recordingName(george, 1, "Hello there", {
      delivery: "calm",
      take: 2,
      pronunciation: [{ word: "Kyiv", say: "Keev" }],
    }),
    old
  )
  const rich = { ...george, delivery: true, varies: true, model: "one" }
  const names = [
    voice.recordingName(rich, 1, "Hello there"),
    voice.recordingName({ ...rich, model: "two" }, 1, "Hello there"),
    voice.recordingName(rich, 1, "Hello there", { delivery: "calm" }),
    voice.recordingName(rich, 1, "Hello there", { take: 1 }),
    voice.recordingName(rich, 1, "Hello there", {
      pronunciation: [{ word: "there", say: "thair" }],
    }),
  ]
  assert.equal(new Set([old, ...names]).size, 6)
  const plain = { voice: "Samantha", scenes: [{ id: "one", say: "One" }] }
  assert.deepEqual(Object.keys(storyboards.clean(plain)).sort(), [
    "height",
    "look",
    "scenes",
    "speed",
    "title",
    "voice",
    "width",
  ])
})

test("a storyboard keeps the choices about its voices", () => {
  const read = storyboards.clean({
    voice: "kokoro/af_heart",
    delivery: "Calm",
    pause: 0.35,
    volume: 0.7,
    pronunciation: [{ word: "Kyiv", say: "Keev" }, {}, null],
    scenes: [
      { id: "a", say: "A", voice: "kokoro/af_heart", delivery: "calm" },
      { id: "b", say: "B", voice: "piper/cori", delivery: "sad", take: 2 },
      { id: "c", say: "C", voice: "none", delivery: "loud", take: -1 },
    ],
  })
  assert.equal(read.delivery, "calm")
  assert.equal(read.pause, 0.35)
  assert.equal(read.volume, 0.7)
  assert.deepEqual(read.pronunciation, [{ word: "Kyiv", say: "Keev" }])
  // What is the same as the rest of the video follows it.
  assert.deepEqual(
    read.scenes.map(({ voice, delivery, take }) => [voice, delivery, take]),
    [
      [undefined, undefined, undefined],
      ["piper/cori", "sad", 2],
      [undefined, undefined, undefined],
    ]
  )
  assert.deepEqual(storyboards.clean(read), read)
  const usual = storyboards.clean({
    pause: 0.65,
    volume: 1,
    pronunciation: [],
    scenes: [],
  })
  assert.ok(
    !("pause" in usual || "volume" in usual || "pronunciation" in usual)
  )
  // Longer pauses make a longer video.
  const long = storyboards.plan({ ...read, pause: 2 }).duration
  assert.ok(long > storyboards.plan(read).duration + 2)
})

test("a model is only used when all of it arrived", async (t) => {
  const root = await temp(t)
  use(t, root)
  const files = await temp(t)
  await fs.mkdir(join(files, "pack"))
  const { needs } = models.find("supertonic")
  for (const name of needs.slice(1))
    await fs.writeFile(join(files, "pack", name), name)
  const pack = (name) => {
    execFileSync("/usr/bin/tar", ["-cjf", join(files, name), "pack"], {
      cwd: files,
    })
  }
  pack("part.tar.bz2")
  await fs.writeFile(join(files, "pack", needs[0]), "here")
  pack("whole.tar.bz2")
  const part = async (name) => {
    const data = await fs.readFile(join(files, name))
    return {
      name,
      size: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
    }
  }
  const { requests, base } = await listen(t, async (req, res) =>
    res.end(await fs.readFile(join(files, req.url)))
  )
  const from = base + "/"
  const install = async (name, change) =>
    models.install("supertonic", {
      from,
      parts: [{ ...(await part(name)), ...change }],
    })
  await assert.rejects(
    install("whole.tar.bz2", { sha256: "0".repeat(64) }),
    /damaged/
  )
  await assert.rejects(install("part.tar.bz2"), /missing a file/)
  assert.equal(await models.installed("supertonic"), false)
  await assert.rejects(
    voice.chooseVoice("supertonic/en/f1"),
    /Supertonic 3’s voices aren’t on this Mac/
  )
  await install("whole.tar.bz2")
  assert.equal(await models.installed("supertonic"), true)
  assert.deepEqual(await fs.readdir(root), ["supertonic"])
  assert.equal((await voice.chooseVoice("supertonic/de/m2")).language, "de")
  // Installed already, so nothing is fetched.
  const before = requests.length
  await install("whole.tar.bz2")
  assert.equal(requests.length, before)
  // Removing it leaves everything else in the folder alone.
  await fs.writeFile(join(root, "mine.txt"), "keep")
  await models.remove("supertonic")
  assert.deepEqual(await fs.readdir(root), ["mine.txt"])
  await assert.rejects(models.remove("../.."), /no voice model/)
  await assert.rejects(models.install("nobody"), /no voice model/)
})

test("the usual voice is used, unless it is gone", async (t) => {
  const root = await temp(t)
  use(t, root)
  const store = (list) => ({
    list: async () => [],
    voices: async () => [],
    services: { voices: async () => list },
  })
  const sarah = {
    id: "elevenlabs/sarah",
    name: "Sarah",
    language: "en",
    quality: "",
    source: "ElevenLabs",
    cloud: "elevenlabs",
  }
  const first = await voice.chooseVoice("", store([sarah]))
  // A voice that costs money is never the first choice by itself.
  assert.equal(first.source, undefined)
  await voice.setDefaultVoice(sarah.id)
  assert.equal(await voice.defaultVoice(), sarah.id)
  assert.equal((await voice.chooseVoice("", store([sarah]))).id, sarah.id)
  assert.equal((await voice.chooseVoice("", store([]))).id, first.id)
  await assert.rejects(voice.chooseVoice(sarah.id), /only the app can use it/)
  await assert.rejects(
    voice.chooseVoice(sarah.id, store([])),
    /isn’t available with your account/
  )
  await voice.setDefaultVoice("")
  assert.equal(await voice.defaultVoice(), "")
})

test("cloud keys are checked, sealed and never shown", async (t) => {
  const dir = await temp(t)
  const { requests, base } = await listen(t, (req, res) => {
    if (req.url === "/moved")
      return res.end(JSON.stringify({ data: [{ id: "stolen", name: "No" }] }))
    if (req.headers.authorization === "Bearer sk-moved")
      return res.writeHead(302, { location: base + "/moved" }).end()
    if (req.headers.authorization !== "Bearer sk-good")
      return res.writeHead(401).end(JSON.stringify({ message: "Bad key" }))
    res.end(
      JSON.stringify({
        data: [
          { id: "v-1", name: "Ada", language: "en" },
          { id: "../v", name: "Broken", language: "en" },
        ],
      })
    )
  })
  const make = () =>
    cloud.createVoiceServices({ dir, vault, bases: { cartesia: base } })
  const services = make()
  await assert.rejects(services.save("cartesia", {}), /Enter your API key/)
  await assert.rejects(services.save("nobody", { key: "x" }), /Choose a voice/)
  await assert.rejects(
    services.save("cartesia", { key: "sk-bad" }),
    /Cartesia refused the API key/
  )
  // The key never follows the service to another address.
  await assert.rejects(services.save("cartesia", { key: "sk-moved" }))
  assert.ok(!requests.some((r) => r.url === "/moved"))
  assert.equal(existsSync(join(dir, "voice-services.json")), false)
  const saved = await services.save("cartesia", { key: " sk-good " })
  assert.equal(saved.connected, true)
  assert.equal(saved.voices, 1)
  const file = await fs.readFile(join(dir, "voice-services.json"), "utf8")
  const shown = JSON.stringify([
    saved,
    await services.list(),
    await services.voices(),
  ])
  for (const text of [file, shown]) assert.ok(!text.includes("sk-good"))
  assert.ok(!shown.includes("sealed"))
  const mode = (await fs.stat(join(dir, "voice-services.json"))).mode & 0o777
  assert.equal(mode, 0o600)
  // Another model needs no key. An unknown one is not taken.
  const next = await services.save("cartesia", { model: "sonic-3.5" })
  assert.equal(next.model, "sonic-3.5")
  assert.equal((await make().voices())[0].model, "sonic-3.5")
  await services.remove("cartesia")
  assert.deepEqual(await services.voices(), [])
})

test("each cloud service is asked in its own way", async (t) => {
  const dir = await temp(t)
  const sound = tone(1, 44100)
  const letters = [..."Hello there."]
  const alignment = {
    characters: letters,
    character_start_times_seconds: letters.map((_, i) => i / 20),
    character_end_times_seconds: letters.map((_, i) => (i + 1) / 20),
  }
  let refuse
  const { requests, base } = await listen(t, (req, res) => {
    const json = (data) => res.end(JSON.stringify(data))
    const [, service, ...path] = req.url.split("/")
    if (refuse && req.method === "POST")
      return res
        .writeHead(refuse)
        .end(JSON.stringify({ detail: { message: "No credit" } }))
    if (service === "elevenlabs")
      return path[1].startsWith("voices")
        ? json({
            voices: [
              {
                voice_id: "sarah1",
                name: "Sarah - Mature, Reassuring",
                labels: { language: "en" },
              },
            ],
          })
        : json({ audio_base64: sound.toString("base64"), alignment })
    if (service === "gemini")
      return path[1].startsWith("voices")
        ? json({ voices: [] })
        : json({
            steps: [
              { type: "thought" },
              {
                type: "model_output",
                content: [{ type: "audio", data: sound.toString("base64") }],
              },
            ],
          })
    if (service === "cartesia") {
      if (path[0].startsWith("voices"))
        return json({ data: [{ id: "ada", name: "Ada", language: "en" }] })
      const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`)
      send({ type: "chunk", data: sound.subarray(44).toString("base64") })
      send({
        type: "timestamps",
        word_timestamps: {
          words: ["Hello", "there."],
          start: [0.05, 0.4],
          end: [0.35, 0.8],
        },
      })
      send({ type: "done" })
      return res.end()
    }
    if (path[1] === "projects") return json({ projects: [] })
    if (path[1] === "models")
      return json({
        tts: [
          {
            architecture: "aura-2",
            canonical_name: "aura-2-thalia-en",
            name: "thalia",
            languages: ["en", "en-US"],
          },
          { architecture: "aura", canonical_name: "aura-old", name: "old" },
        ],
      })
    res.end(sound)
  })
  const names = ["elevenlabs", "gemini", "cartesia", "deepgram"]
  const services = cloud.createVoiceServices({
    dir,
    vault,
    bases: Object.fromEntries(names.map((id) => [id, base + "/" + id])),
  })
  for (const id of names) await services.save(id, { key: "sk-" + id })
  const all = await services.voices()
  assert.deepEqual(
    names.map((id) => all.find((v) => v.cloud === id).id),
    [
      "elevenlabs/sarah1",
      "gemini/Kore",
      "cartesia/ada",
      "deepgram/flux-sienna-en",
    ]
  )
  assert.equal(all[0].name, "Sarah")
  // Flux voices can be livelier. The older ones have one tone.
  const plain = all.find((v) => v.id === "deepgram/aura-2-thalia-en")
  assert.equal(plain.delivery, undefined)
  assert.ok(!all.some((v) => v.id.includes("aura-old")))
  const speak = async (id, options) => {
    const said = await services.speak(
      all.find((v) => v.cloud === id),
      { text: "Hello there.", ...options }
    )
    assert.ok(said.sound.length > 1000)
    return { said, sent: requests.at(-1) }
  }
  const how = { speed: 1.3, delivery: "calm" }
  const eleven = await speak("elevenlabs", { ...how, take: 3 })
  assert.equal(eleven.sent.headers["xi-api-key"], "sk-elevenlabs")
  assert.match(eleven.sent.body.inputs[0].text, /^\[calm and unhurried\] Hello/)
  assert.equal(eleven.sent.body.seed, 3)
  assert.equal(eleven.said.speed, 1.3)
  assert.deepEqual(
    eleven.said.words.map((w) => w.text),
    ["Hello", "there."]
  )
  await services.save("elevenlabs", { model: "eleven_flash_v2_5" })
  const [flash] = await services.voices()
  const { speed } = await services.speak(flash, { text: "Hi.", ...how })
  // It goes up to 1.2, and the app does the rest.
  assert.equal(requests.at(-1).body.voice_settings.speed, 1.2)
  assert.ok(Math.abs(speed * 1.2 - 1.3) < 0.001)
  const gemini = await speak("gemini", how)
  assert.equal(gemini.sent.headers["x-goog-api-key"], "sk-gemini")
  assert.equal(
    gemini.sent.body.input[0].content[0].annotations[0].style,
    "calm and unhurried"
  )
  assert.equal(gemini.said.speed, 1.3)
  const cartesia = await speak("cartesia", how)
  assert.deepEqual(cartesia.sent.body.generation_config, {
    speed: 1.3,
    emotion: "calm",
  })
  assert.equal(cartesia.said.words[1].start, 0.4)
  assert.equal(cartesia.said.sound.toString("latin1", 0, 4), "RIFF")
  const deepgram = await speak("deepgram", how)
  assert.equal(deepgram.sent.headers.authorization, "Token sk-deepgram")
  assert.match(
    deepgram.sent.url,
    /v2\/speak\?model=flux-sienna-en.*speed=1\.3&expressivity=-1/
  )
  await services.speak(plain, { text: "[sighs] Hi.", ...how })
  assert.match(requests.at(-1).url, /v1\/speak\?model=aura-2.*speed=1\.3$/)
  assert.deepEqual(requests.at(-1).body, { text: "Hi." })

  // Directions reach each service in its own form.
  const acted = {
    text: "[laughs] Hello [whispers] there.",
    delivery: "scared",
    direction: "Voice shaking",
    character: "A radio host",
    before: "Before.",
    after: "After.",
  }
  await services.save("elevenlabs", { model: "eleven_v4" })
  const v4 = (await speak("elevenlabs", acted)).sent.body
  assert.equal(
    v4.inputs[0].text,
    "[Voice shaking] [laughs] Hello [whispers] there."
  )
  assert.equal(v4.settings.stability, 0.25)
  const [old] = (await services.voices()).map((v) => ({
    ...v,
    model: "eleven_v3",
  }))
  await services.speak(old, acted)
  assert.equal(requests.at(-1).body.settings.stability, 0)
  await services.speak({ ...old, model: "eleven_multilingual_v2" }, acted)
  const v2 = requests.at(-1).body
  assert.equal(v2.text, "Hello there.")
  assert.equal(v2.previous_text, "Before.")
  assert.equal(v2.voice_settings.style, 0.4)
  const said = (await speak("gemini", acted)).sent.body.input[0].content[0]
  assert.equal(said.text, "<laugh> Hello there.")
  assert.equal(
    said.annotations[0].style,
    "A radio host; Voice shaking; whispers"
  )
  const sonic = (await speak("cartesia", acted)).sent.body
  assert.equal(sonic.transcript, "[laughter] Hello there.")
  assert.equal(sonic.generation_config.emotion, "scared")
  // No key is ever part of an address.
  assert.ok(requests.every((r) => !r.url.includes("sk-")))
  refuse = 402
  await assert.rejects(speak("elevenlabs"), /no credit left/)
  refuse = 429
  await assert.rejects(speak("gemini"), /limiting requests/)
  refuse = 422
  await assert.rejects(speak("cartesia"), /Cartesia: No credit/)
  refuse = undefined

  // In a storyboard, a cloud line is paid for once.
  const board = {
    voice: "cartesia/ada",
    volume: 0.5,
    pause: 0.35,
    pronunciation: [{ word: "Kyiv", say: "Hello" }],
    scenes: [
      { id: "a", say: "Kyiv there." },
      { id: "b", say: "Hello there.", voice: "gemini/Kore", delivery: "sad" },
    ],
  }
  const folder = await boardFolder(t, board)
  const store = { list: async () => [], voices: async () => [], services }
  const count = () => requests.filter((r) => r.method === "POST").length
  const before = count()
  const [one, two] = await Promise.all([
    storyboards.hear(folder, "a", { store }),
    storyboards.hear(folder, "a", { store }),
  ])
  assert.equal(one, two)
  assert.equal(count(), before + 1)
  const made = await storyboards.make(folder, { store })
  assert.equal(count(), before + 2)
  assert.equal(join(folder, made.scenes[0].voice.src), one)
  assert.equal(made.voice, "Ada, Kore")
  assert.deepEqual(
    made.scenes[0].words.map((w) => w[0]),
    ["Kyiv", "there."]
  )
  assert.ok(Math.abs(made.scenes[0].voice.start - 0.175) < 0.01)
  assert.ok(made.audio.every((tag) => tag.includes('data-volume="0.5"')))
  assert.equal((await storyboards.status(folder)).approved, true)
  // Turning it down records nothing again.
  const { board: read, key } = await storyboards.status(folder)
  await storyboards.save(folder, { ...read, volume: 0.3 }, key)
  await storyboards.make(folder, { store })
  assert.equal(count(), before + 2)
  // Another take does.
  const again = await storyboards.status(folder)
  again.board.scenes[1].take = 1
  await storyboards.save(folder, again.board, again.key)
  await storyboards.make(folder, { store })
  assert.equal(count(), before + 3)
  await assert.rejects(storyboards.make(folder), /only the app can use it/)
})

test("a line keeps its directions apart from its words", async (t) => {
  assert.equal(cloud.spokenText("Well [sighs], ok."), "Well, ok.")
  assert.equal(cloud.spokenText("A  plain , line"), "A  plain , line")
  const board = storyboards.clean({
    direction: "A tired [radio] host",
    scenes: [
      { id: "a", say: "[whispers] They stopped.", direction: "Barely a sound" },
    ],
  })
  assert.equal(board.direction, "A tired radio host")
  assert.equal(board.scenes[0].direction, "Barely a sound")
  assert.deepEqual(storyboards.clean(board), board)
  // A voice that can't act keeps its recording. One that can records again.
  const name = (speaker, text, how) =>
    voice.recordingName({ id: "x", ...speaker }, 1, text, how)
  const how = { direction: "Barely a sound", character: "A host" }
  assert.equal(name({}, "[whispers] Hi.", how), name({}, "Hi."))
  const actor = { delivery: true, directs: true }
  assert.notEqual(name(actor, "Hi.", how), name(actor, "Hi."))
  assert.notEqual(name(actor, "[whispers] Hi."), name(actor, "Hi."))
  // Shown without a voice, only the words are there.
  const folder = await boardFolder(t, { ...board, voice: "none" })
  const made = await storyboards.make(folder)
  assert.equal(made.scenes[0].say, "They stopped.")
  assert.deepEqual(
    made.scenes[0].words.map((w) => w[0]),
    ["They", "stopped."]
  )
})

test("a service's name decides between voices with one name", async (t) => {
  use(t, await temp(t))
  const list = ["Untitled voice", "Bella"].map((name, i) => ({
    id: "elevenlabs/" + i,
    name,
    language: "en",
    source: "ElevenLabs",
    cloud: "elevenlabs",
  }))
  const store = {
    list: async () => [],
    services: { voices: async () => list },
  }
  const all = [{ id: "kitten/bella", name: "Bella", language: "en" }, ...list]
  const choose = async (name) => (await voice.chooseVoice(name, store, all)).id
  assert.equal(await choose("Bella"), "kitten/bella")
  assert.equal(await choose("Bella (ElevenLabs)"), "elevenlabs/1")
  assert.equal(await choose("elevenlabs/bella"), "elevenlabs/1")
  assert.equal(await choose("ElevenLabs"), "elevenlabs/1")
  await assert.rejects(choose("ElevenLabs Nobody"), /isn’t available|no voice/)
  // Agents outside the app don't swap it for another voice in silence.
  await voice.setDefaultVoice("elevenlabs/1")
  await assert.rejects(voice.chooseVoice(""), /only the app can record it/)
})

test("a soft part of a line stays soft", async (t) => {
  const dir = await temp(t)
  const rate = 48000
  const audio = new Float32Array(rate * 8).map(
    (_, i) => (i < rate * 4 ? 0.3 : 0.03) * Math.sin(i / 9)
  )
  const sound = kokoro.wav({ audio: [audio], length: audio.length, rate })
  const levels = async (delivery) => {
    const file = join(dir, (delivery ?? "usual") + ".wav")
    await voice.record("Loud then soft", {
      voice: { cloud: "x", delivery: true },
      delivery,
      file,
      store: { services: { speak: async () => ({ sound, speed: 1 }) } },
    })
    const data = (await fs.readFile(file)).subarray(100)
    const peak = (from) => {
      let most = 0
      for (let i = from * rate * 2; i < (from + 1) * rate * 2; i += 2)
        most = Math.max(most, Math.abs(data.readInt16LE(i)))
      return 20 * Math.log10(most / 32768)
    }
    return [peak(1), peak(6)]
  }
  const [loud, soft] = await levels()
  assert.ok(Math.abs(loud - soft - 20) < 1, `${loud} and ${soft}`)
  const [hushed] = await levels("mysterious")
  assert.ok(Math.abs(loud - hushed - 2) < 0.3, `${loud} and ${hushed}`)
})

for (const [id, text] of [
  ["supertonic/en/f1", "Meet Kyiv’s new app. It costs $5 a month."],
  ["pocket/caro", "Meet Kyiv’s new app. It costs $5 a month."],
  ["kitten/bella", "Meet Kyiv’s new app. It costs $5 a month."],
  ["piper/norman", "Meet Kyiv’s new app. It costs $5 a month."],
])
  test(
    id + " reads a line faster and with its words in order",
    { skip: !existsSync(join(real, dirname(id).split("/")[0], "ready.json")) },
    async (t) => {
      use(t, real)
      const dir = await temp(t)
      const speaker = await voice.chooseVoice(id)
      const say = (speed) =>
        voice.record(text, {
          voice: speaker,
          speed,
          file: join(dir, speed + ".wav"),
          pronunciation: [{ word: "Kyiv", say: "Keev" }],
        })
      const usual = await say(1)
      // Some voices change their pace a little with every take, so compare the
      // slowest and fastest speeds, which are far enough apart to tell.
      const slow = await say(0.7)
      const fast = await say(1.4)
      t.diagnostic(`word times are ${usual.times}`)
      assert.ok(
        fast.duration < slow.duration * 0.82,
        `${fast.duration} and ${slow.duration}`
      )
      assert.deepEqual(
        usual.words.map((w) => w.text),
        text.split(" ")
      )
      usual.words.reduce((at, w) => {
        assert.ok(w.start >= at && w.end >= w.start && w.end <= usual.duration)
        return w.start
      }, 0)
    }
  )
