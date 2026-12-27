// The voice models people can download and run on this Mac. Kokoro has its own
// file. The others run on sherpa-onnx, the engine that also transcribes. Speech
// is made in a process of its own, because a damaged model ends the process it
// is loaded in.
const { promises: fs, existsSync } = require("node:fs")
const { spawn } = require("node:child_process")
const { homedir } = require("node:os")
const { dirname, join } = require("node:path")
const kokoro = require("./kokoro.cjs")
const { download } = require("./model-files.cjs")

const release =
  "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/"
const clips =
  "https://huggingface.co/kyutai/tts-voices/resolve/323332d33f997de8394f24a193e1a76df720e01a/voice-zero/"
// Agents run outside the app, so the place can't depend on the app's profile.
const root = () =>
  process.env.MOTIONSMITH_VOICES ||
  join(homedir(), "Library/Application Support/Motionsmith Voices")

const languages =
  "en ar bg cs da de el es et fi fr hi hr hu id it ja ko lt lv nl pl pt ro ru sk sl sv tr uk vi"

// `parts` are the files to fetch. An archive is unpacked into the model's own
// folder, or into a folder in it. `needs` proves that everything arrived.
const own = [
  {
    id: "supertonic",
    name: "Supertonic 3",
    about: "Ten clear voices that each speak 31 languages.",
    licence: "OpenRAIL-M",
    note: "You can publish it. Its licence asks you to say that the voice is made by AI, and not to imitate a real person without their consent.",
    link: "https://huggingface.co/Supertone/supertonic-3",
    // The sound differs a little each time.
    varies: true,
    voices: languages.split(" ").flatMap((language) =>
      ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"].map(
        (name, sid) => ({
          id: `supertonic/${language}/${name.toLowerCase()}`,
          name,
          language,
          sid,
        })
      )
    ),
    parts: [
      {
        name: "sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2",
        size: 128774318,
        sha256:
          "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427",
      },
    ],
    needs: [
      "duration_predictor.int8.onnx",
      "text_encoder.int8.onnx",
      "vector_estimator.int8.onnx",
      "vocoder.int8.onnx",
      "tts.json",
      "unicode_indexer.bin",
      "voice.bin",
    ],
    config: (at) => ({
      supertonic: {
        durationPredictor: at("duration_predictor.int8.onnx"),
        textEncoder: at("text_encoder.int8.onnx"),
        vectorEstimator: at("vector_estimator.int8.onnx"),
        vocoder: at("vocoder.int8.onnx"),
        ttsJson: at("tts.json"),
        unicodeIndexer: at("unicode_indexer.bin"),
        voiceStyle: at("voice.bin"),
      },
    }),
    say: ({ sid, language }) => ({
      sid,
      numSteps: 8,
      extra: { lang: language },
    }),
  },
  {
    id: "pocket",
    name: "Pocket TTS",
    about: "Four natural narrators, close to real recordings.",
    licence: "CC BY 4.0",
    note: "You can publish it if you credit Kyutai. The voices were donated by LibriVox readers.",
    link: "https://huggingface.co/kyutai/pocket-tts",
    varies: true,
    // It has no speed of its own.
    steady: true,
    voices: [
      ["Bill", "bill_boerst"],
      ["Caro", "caro_davy"],
      ["Peter", "peter_yearsley"],
      ["Stuart", "stuart_bell"],
    ].map(([name, clip]) => ({
      id: "pocket/" + name.toLowerCase(),
      name,
      language: "en",
      clip: clip + ".wav",
    })),
    parts: [
      {
        name: "sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2",
        size: 98337865,
        sha256:
          "f4da7c7bd465f7b91e89191487fe90504396a51d6f0bcf94d0787633e2657293",
      },
      ...[
        [
          "bill_boerst",
          955496,
          "be4815e4fb760ba1b78117545a260cce4a4c124c7657bc5c6127a0fef8ba661f",
        ],
        [
          "caro_davy",
          743528,
          "40c692c005a0268a7a5b6ebae348077d3dca6a86eb6b12bd36e343bbcd71b5f6",
        ],
        [
          "peter_yearsley",
          524448,
          "fbb3920fda7ae26a5a8b317ffcae1d55c0bd5d89d075205f5a52b1e924b83f51",
        ],
        [
          "stuart_bell",
          745776,
          "00c7baeb2fb7a8c1c6198e045b5e853a7ccc04002a51a09b4be3dd7c96994f73",
        ],
      ].map(([name, size, sha256]) => ({
        name: name + ".wav",
        from: clips,
        size,
        sha256,
      })),
    ],
    needs: [
      "lm_flow.int8.onnx",
      "lm_main.int8.onnx",
      "encoder.onnx",
      "decoder.int8.onnx",
      "text_conditioner.onnx",
      "vocab.json",
      "token_scores.json",
      "bill_boerst.wav",
      "caro_davy.wav",
      "peter_yearsley.wav",
      "stuart_bell.wav",
    ],
    config: (at) => ({
      pocket: {
        lmFlow: at("lm_flow.int8.onnx"),
        lmMain: at("lm_main.int8.onnx"),
        encoder: at("encoder.onnx"),
        decoder: at("decoder.int8.onnx"),
        textConditioner: at("text_conditioner.onnx"),
        vocabJson: at("vocab.json"),
        tokenScoresJson: at("token_scores.json"),
        voiceEmbeddingCacheCapacity: 1,
      },
    }),
    say: ({ clip }, { at, take, sherpa }) => {
      const wave = sherpa.readWave(at(clip), false)
      return {
        referenceAudio: wave.samples,
        referenceSampleRate: wave.sampleRate,
        numSteps: 5,
        extra: { max_reference_audio_len: 12, seed: 42 + take },
      }
    },
  },
  {
    id: "kitten",
    name: "Kitten TTS Mini",
    about: "Eight lively voices in the smallest download.",
    licence: "Apache 2.0",
    note: "Free to publish.",
    link: "https://huggingface.co/KittenML/kitten-tts-mini-0.8",
    voices: [
      ["Bella", 1],
      ["Jasper", 0],
      ["Luna", 3],
      ["Bruno", 2],
      ["Rosie", 5],
      ["Hugo", 4],
      ["Kiki", 7],
      ["Leo", 6],
    ].map(([name, sid]) => ({
      id: "kitten/" + name.toLowerCase(),
      name,
      language: "en-US",
      sid,
    })),
    parts: [
      {
        name: "kitten-mini-en-v0_8.tar.bz2",
        size: 67547594,
        sha256:
          "518f9b130320f690d5b5476df77bde4215fca67773cda16710318e5081234b9d",
      },
    ],
    needs: ["model.onnx", "voices.bin", "tokens.txt", "espeak-ng-data/phontab"],
    config: (at) => ({
      kitten: {
        model: at("model.onnx"),
        voices: at("voices.bin"),
        tokens: at("tokens.txt"),
        dataDir: at("espeak-ng-data"),
      },
    }),
    say: ({ sid }) => ({ sid }),
  },
  {
    id: "piper",
    name: "Piper",
    about: "Two calm readers, one British and one American. The fastest here.",
    licence: "MIT",
    note: "Free to publish. The voices were made from public domain recordings.",
    link: "https://huggingface.co/rhasspy/piper-voices",
    voices: [
      ["Cori", "en-GB", "cori", "en_GB-cori-high"],
      ["Norman", "en-US", "norman", "en_US-norman-medium"],
    ].map(([name, language, place, file]) => ({
      id: "piper/" + place,
      name,
      language,
      place,
      file: file + ".onnx",
    })),
    parts: [
      {
        name: "vits-piper-en_GB-cori-high-fp16.tar.bz2",
        into: "cori",
        size: 58620472,
        sha256:
          "eaea2e2fadd5f349797cccc27fb393176b406d695c147819be8556af8ab3be63",
      },
      {
        name: "vits-piper-en_US-norman-medium-fp16.tar.bz2",
        into: "norman",
        size: 35897612,
        sha256:
          "996fdc26bf48233e33c8fd5c65d5701daa6ae4ee152957d61d6621530020fcdd",
      },
    ],
    needs: [
      "cori/en_GB-cori-high.onnx",
      "cori/tokens.txt",
      "cori/espeak-ng-data/phontab",
      "norman/en_US-norman-medium.onnx",
      "norman/tokens.txt",
      "norman/espeak-ng-data/phontab",
    ],
    config: (at, { place, file }) => ({
      vits: {
        model: at(join(place, file)),
        tokens: at(join(place, "tokens.txt")),
        dataDir: at(join(place, "espeak-ng-data")),
      },
    }),
    say: () => ({ sid: 0 }),
  },
]
const find = (id) => own.find((m) => m.id === id)
const folder = (id) => join(root(), id)
const ready = (id) => join(folder(id), "ready.json")
const sizeOf = ({ parts }) => parts.reduce((n, p) => n + p.size, 0)

async function installed(id) {
  if (id === "kokoro") return kokoro.installed()
  const model = find(id)
  if (!model || !existsSync(ready(id))) return false
  return model.needs.every((name) => existsSync(join(folder(id), name)))
}

// What the Audio page shows, the best all-round model first.
async function list() {
  const all = [
    {
      id: "kokoro",
      name: "Kokoro",
      about: "28 warm American and British voices. The best place to start.",
      licence: "Apache 2.0",
      note: "Free to publish. Says exactly when each word is spoken.",
      link: "https://huggingface.co/hexgrad/Kokoro-82M",
      size: kokoro.size,
      voices: kokoro.voices.length,
      languages: 1,
      sample: "kokoro/af_heart",
      unavailable:
        process.arch === "arm64" ? undefined : "Needs a Mac with Apple silicon",
    },
    ...own.map((m) => ({
      id: m.id,
      name: m.name,
      about: m.about,
      licence: m.licence,
      note: m.note,
      link: m.link,
      size: sizeOf(m),
      voices: new Set(m.voices.map((v) => v.name)).size,
      languages: new Set(m.voices.map((v) => v.language.split("-")[0])).size,
      sample: m.voices[0].id,
    })),
  ]
  return Promise.all(
    all.map(async (m) => ({ ...m, installed: await installed(m.id) }))
  )
}

async function voices() {
  const found = []
  if (await installed("kokoro")) found.push(...kokoro.voices)
  for (const model of own)
    if (await installed(model.id))
      found.push(
        ...model.voices.map(({ id, name, language }) => ({
          id,
          name,
          language,
          quality: "",
          engine: model.id,
          ...(model.varies && { varies: true }),
        }))
      )
  return found
}

function unpack(file, into, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "/usr/bin/tar",
      // The recordings some models bring along are not ours to use.
      [
        "-xjf",
        file,
        "--strip-components",
        "1",
        "--exclude",
        "*/test_wavs*",
      ].concat("-C", into),
      { signal, stdio: "ignore" }
    )
    child.on("error", reject)
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(Error("The download could not be unpacked. Try again."))
    )
  })
}

// Nothing counts as installed until every part has been checked and unpacked.
async function install(id, { signal, progress, from, parts } = {}) {
  if (id === "kokoro") {
    return kokoro.install({ signal, progress, ...(from && { from }) })
  }
  const model = find(id)
  if (!model) throw Error("There is no voice model called " + id + ".")
  if (await installed(id)) return
  parts ??= model.parts
  const total = parts.reduce((n, p) => n + p.size, 0)
  // Finished downloads stay here if the user stops, and are used next time.
  const fetched = folder(id) + ".download"
  const staging = folder(id) + ".new"
  await fs.rm(staging, { recursive: true, force: true })
  await fs.mkdir(staging, { recursive: true })
  let before = 0
  try {
    for (const part of parts) {
      await download({
        dir: fetched,
        from: from ?? part.from ?? release,
        files: [part],
        signal,
        progress: (done) => progress?.(before + done, total),
      })
      before += part.size
      const file = join(fetched, part.name)
      const into = join(staging, part.into ?? "")
      await fs.mkdir(into, { recursive: true })
      if (part.name.endsWith(".tar.bz2")) await unpack(file, into, signal)
      else await fs.copyFile(file, join(into, part.name))
    }
    signal?.throwIfAborted()
    const missing = model.needs.find((name) => !existsSync(join(staging, name)))
    if (missing) throw Error("The download is missing a file. Try again.")
    await fs.writeFile(
      join(staging, "ready.json"),
      JSON.stringify({ model: id, licence: model.licence, from: model.link })
    )
    await fs.rm(folder(id), { recursive: true, force: true })
    await fs.rename(staging, folder(id))
    await fs.rm(fetched, { recursive: true, force: true })
  } finally {
    await fs.rm(staging, { recursive: true, force: true })
  }
}

// Only what the app downloaded itself, by name.
async function remove(id) {
  if (id === "kokoro") return kokoro.remove()
  if (!find(id)) throw Error("There is no voice model called " + id + ".")
  for (const end of ["", ".download", ".new"])
    await fs.rm(folder(id) + end, { recursive: true, force: true })
}

function child(args, { input = "", signal }) {
  return new Promise((resolve, reject) => {
    const running = spawn(process.execPath, [__filename, ...args], {
      signal,
      timeout: 300000,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    })
    let out = ""
    let problem = ""
    running.stdout.on("data", (data) => (out += data))
    running.stderr.on(
      "data",
      (data) => (problem = (problem + data).slice(-4000))
    )
    running.stdin.on("error", () => {})
    running.on("error", reject)
    running.on("close", (code) => {
      try {
        // The engine can print lines of its own first.
        if (code === 0)
          return resolve(JSON.parse(out.trim().split("\n").at(-1)))
      } catch {
        /* Reported below. */
      }
      const said = problem.match(/^motionsmith: (.+)$/m)?.[1]
      reject(Error(said || "The voice stopped. Try again or choose another."))
    })
    running.stdin.end(input)
  })
}

// These models trip over "$5" and "2026", so spell them out first.
const plain = (text) =>
  kokoro
    .readWords(text)
    .map((w) => w.said + (w.pause === "—" ? "," : w.pause))
    .join(" ")

// Read a passage into a WAV file. Returns the speed that is still to be
// applied, and the word times if the model knows them.
async function speak(text, { voice, speed, take = 0, file, signal }) {
  if (voice.engine === "kokoro") {
    const { words } = await kokoro.speak(text, { voice, speed, file, signal })
    return { words, speed: 1 }
  }
  const model = find(voice.engine)
  if (!model || !(await installed(model.id)))
    throw Error("That voice isn’t on this Mac. Get it on the Audio page.")
  const english = voice.language.startsWith("en")
  await child(
    ["speak", voice.id, String(model.steady ? 1 : speed), String(take), file],
    {
      input: english ? plain(text) : text,
      signal,
    }
  )
  return { speed: model.steady ? speed : 1 }
}

// Parakeet, which transcribes footage, also hears when a voice says each word.
const ears = () =>
  join(
    process.env.HYPERFRAMES_CACHE_DIR || join(homedir(), ".cache/hyperframes"),
    "parakeet/parakeet-tdt-0.6b-v3-int8"
  )
const canHear = () => require("./speech.cjs").installed()
const listen = async (file, signal) =>
  (await canHear()) ? child(["hear", file], { signal }) : undefined

function synthesize(id, speed, take, text) {
  const sherpa = require("sherpa-onnx-node")
  const model = find(id.split("/")[0])
  const voice = model.voices.find((v) => v.id === id)
  const at = (name) => join(folder(model.id), name)
  const tts = new sherpa.OfflineTts({
    model: {
      ...model.config(at, voice),
      numThreads: 4,
      provider: "cpu",
      debug: false,
    },
    maxNumSentences: 1,
  })
  const { samples, sampleRate } = tts.generate({
    text,
    // Electron doesn't allow memory that belongs to a library.
    enableExternalBuffer: false,
    generationConfig: new sherpa.GenerationConfig({
      speed,
      silenceScale: 0.2,
      ...model.say(voice, { at, take, sherpa }),
    }),
  })
  if (!samples.length) throw Error("This voice didn’t say anything.")
  return { audio: [samples], length: samples.length, rate: sampleRate }
}

function hear(file) {
  const sherpa = require("sherpa-onnx-node")
  const at = (name) => join(ears(), name)
  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: at("encoder.int8.onnx"),
        decoder: at("decoder.int8.onnx"),
        joiner: at("joiner.int8.onnx"),
      },
      tokens: at("tokens.txt"),
      numThreads: 4,
      modelType: "nemo_transducer",
      debug: 0,
    },
  })
  const wave = sherpa.readWave(file, false)
  const stream = recognizer.createStream()
  stream.acceptWaveform({
    samples: wave.samples,
    sampleRate: wave.sampleRate,
  })
  recognizer.decode(stream)
  const { tokens, timestamps } = recognizer.getResult(stream)
  const words = []
  tokens.forEach((token, i) => {
    if (/^[\s▁]/.test(token) || !words.length)
      words.push({ text: "", start: timestamps[i], end: timestamps[i] })
    words.at(-1).text += token.replace(/^[\s▁]+/, "")
    words.at(-1).end = timestamps[i] + 0.08
  })
  return words
}

async function main([action, ...args]) {
  if (action === "hear") return hear(args[0])
  const [id, speed, take, file] = args
  let text = ""
  for await (const chunk of process.stdin.setEncoding("utf8")) text += chunk
  await fs.mkdir(dirname(file), { recursive: true })
  await fs.writeFile(
    file,
    kokoro.wav(synthesize(id, Number(speed), Number(take), text))
  )
  return {}
}

module.exports = {
  canHear,
  find,
  folder,
  install,
  installed,
  list,
  listen,
  plain,
  remove,
  root,
  speak,
  voices,
}
if (require.main === module)
  main(process.argv.slice(2)).then(
    (result) => {
      process.stdout.write("\n" + JSON.stringify(result) + "\n", () =>
        process.exit(0)
      )
    },
    (error) => {
      console.error("motionsmith: " + error.message)
      process.exit(1)
    }
  )
