// Cloud voices, used with the person's own API key. Keys are encrypted with the
// Mac's Keychain, read only in the main process and never sent to a window.
// Names of voices are kept in a plain file, so a storyboard can show them
// offline. A script is only sent when someone chose one of these voices.
const fs = require("node:fs/promises")
const { join } = require("node:path")
const { randomUUID } = require("node:crypto")

const day = 86400000
const maxVoices = 300
const mostAudio = 200 * 1024 * 1024
const language = (code) => String(code || "").replace("_", "-")
const clean = (value, max = 80) =>
  String(value ?? "")
    .replace(/[\x00-\x1f\x7f]+/g, " ")
    .trim()
    .slice(0, max)

// How a line is said, in the words that each service understands.
const deliveries = {
  calm: { style: "calm and unhurried", emotion: "calm", stability: 0.75 },
  warm: { style: "warm and friendly", emotion: "affectionate", stability: 0.5 },
  cheerful: { style: "cheerful and upbeat", emotion: "happy", stability: 0.4 },
  excited: {
    style: "excited and energetic",
    emotion: "excited",
    stability: 0.3,
  },
  confident: {
    style: "confident and clear",
    emotion: "confident",
    stability: 0.6,
  },
  serious: {
    style: "serious and measured",
    emotion: "determined",
    stability: 0.7,
  },
  mysterious: {
    style: "hushed and mysterious",
    emotion: "mysterious",
    stability: 0.4,
  },
  sad: { style: "sad and gentle", emotion: "sad", stability: 0.45 },
}

// 16 bit mono sound without a header, as a WAV file.
function wrap(pcm, rate) {
  const head = Buffer.alloc(44)
  head.write("RIFF")
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write("WAVEfmt ", 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write("data", 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}

// Join timed characters into words. Directions in [brackets] are not spoken.
function lettersToWords(alignment) {
  const letters = alignment?.characters
  const starts = alignment?.character_start_times_seconds
  const ends = alignment?.character_end_times_seconds
  if (!Array.isArray(letters) || !starts || !ends) return
  const words = []
  let word
  let aside = 0
  letters.forEach((letter, i) => {
    if (letter === "[") aside++
    if (aside || /^\s*$/.test(letter)) {
      word = undefined
      if (letter === "]") aside = Math.max(0, aside - 1)
      return
    }
    if (!word) words.push((word = { text: "", start: starts[i], end: ends[i] }))
    word.text += letter
    word.end = ends[i]
  })
  return words.length ? words : undefined
}

const clamp = (n, low, high) => Math.min(high, Math.max(low, n))
const services = {
  elevenlabs: {
    name: "ElevenLabs",
    about: "Very expressive, in 90 languages. Uses the voices in your account.",
    base: "https://api.elevenlabs.io",
    keys: "https://elevenlabs.io/app/settings/api-keys",
    header: (key) => ({ "xi-api-key": key }),
    models: [
      { id: "eleven_v4", name: "Eleven v4 · Most expressive" },
      { id: "eleven_v3", name: "Eleven v3" },
      { id: "eleven_multilingual_v2", name: "Multilingual v2 · Steady" },
      { id: "eleven_flash_v2_5", name: "Flash v2.5 · Cheapest" },
    ],
    limit: 4000,
    async voices(call) {
      const found = []
      let next = ""
      do {
        const page = await call(
          "/v2/voices?page_size=100&include_total_count=false" +
            (next && "&next_page_token=" + encodeURIComponent(next))
        )
        for (const v of page.voices ?? [])
          found.push({
            key: v.voice_id,
            // "Sarah - Mature, Reassuring" is a name and a description.
            name: clean(v.name).split(/ [-–] /)[0],
            language: language(
              v.labels?.language ?? v.verified_languages?.[0]?.language
            ),
          })
        next = page.has_more ? page.next_page_token : ""
      } while (next && found.length < maxVoices)
      return found
    },
    async speak(call, { model, key, text, speed, delivery, take }) {
      const { style, stability = 0.5 } = deliveries[delivery] ?? {}
      const seed = take ? { seed: take } : {}
      // The newer models take directions in the text, but no speed.
      const directed = /^eleven_v[34]/.test(model)
      const own = directed ? 1 : clamp(speed, 0.7, 1.2)
      const sound = directed
        ? await call(
            "/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_128",
            {
              model_id: model,
              inputs: [
                { text: (style ? `[${style}] ` : "") + text, voice_id: key },
              ],
              settings: { stability },
              ...seed,
            }
          )
        : await call(
            `/v1/text-to-speech/${encodeURIComponent(key)}/with-timestamps?output_format=mp3_44100_128`,
            {
              model_id: model,
              text,
              voice_settings: {
                stability,
                similarity_boost: 0.75,
                speed: own,
              },
              ...seed,
            }
          )
      return {
        sound: Buffer.from(sound.audio_base64 ?? "", "base64"),
        words: lettersToWords(sound.alignment),
        speed: speed / own,
      }
    },
  },
  gemini: {
    name: "Google Gemini",
    about: "30 natural voices that follow the delivery you choose.",
    base: "https://generativelanguage.googleapis.com",
    keys: "https://aistudio.google.com/apikey",
    header: (key) => ({ "x-goog-api-key": key }),
    models: [
      { id: "gemini-3.8-flash-tts", name: "Gemini 3.8 Flash TTS" },
      {
        id: "gemini-3.8-flash-lite-tts",
        name: "Gemini 3.8 Flash-Lite TTS · Cheaper",
      },
    ],
    limit: 4000,
    // These speak whatever language the text is in.
    async voices(call) {
      // Asking for the list checks the key without making any speech.
      await call("/v1beta/voices?page_size=1")
      return "Kore Puck Zephyr Charon Fenrir Leda Orus Aoede Callirrhoe Autonoe Enceladus Iapetus Umbriel Algieba Despina Erinome Algenib Rasalgethi Laomedeia Achernar Alnilam Schedar Gacrux Pulcherrima Achird Zubenelgenubi Vindemiatrix Sadachbia Sadaltager Sulafat"
        .split(" ")
        .map((name) => ({ key: name, name, language: "" }))
    },
    async speak(call, { model, key, text, speed, delivery }) {
      const { style } = deliveries[delivery] ?? {}
      const answer = await call("/v1beta/interactions", {
        model,
        input: [
          {
            type: "user_input",
            content: [
              {
                type: "text",
                text,
                ...(style && {
                  annotations: [{ type: "speech_metadata", style }],
                }),
              },
            ],
          },
        ],
        response_format: { type: "audio", mime_type: "audio/wav" },
        generation_config: { speech_config: [{ voice: key }] },
      })
      const data = (answer.steps ?? [])
        .flatMap((step) => step?.content ?? [])
        .find((part) => part?.type === "audio" && part.data)?.data
      return { sound: Buffer.from(data ?? "", "base64"), speed }
    },
  },
  cartesia: {
    name: "Cartesia",
    about: "Fast and lifelike in 44 languages, with exact word times.",
    base: "https://api.cartesia.ai",
    keys: "https://play.cartesia.ai/keys",
    header: (key) => ({
      Authorization: "Bearer " + key,
      "Cartesia-Version": "2026-08-14",
    }),
    models: [
      { id: "sonic-3.6", name: "Sonic 3.6" },
      { id: "sonic-3.5", name: "Sonic 3.5" },
    ],
    limit: 4000,
    async voices(call) {
      const found = []
      let after = ""
      do {
        const page = await call(
          "/voices?limit=100" +
            (after && "&starting_after=" + encodeURIComponent(after))
        )
        const list = page.data ?? []
        for (const v of list)
          if (v.status !== "archived")
            found.push({
              key: v.id,
              name: clean(v.name),
              language: language(
                v.accents?.find((a) => a.is_native)?.locale ??
                  v.accents?.[0]?.locale ??
                  v.language
              ),
            })
        after = page.has_more ? list.at(-1)?.id : ""
      } while (after && found.length < maxVoices)
      return found
    },
    async speak(call, { model, key, text, speed, delivery, spoken }) {
      const rate = 44100
      const { emotion } = deliveries[delivery] ?? {}
      const events = await call(
        "/tts/sse",
        {
          model_id: model,
          transcript: text,
          voice: { id: key },
          ...(spoken && { language: spoken.split("-")[0] }),
          output_format: {
            container: "raw",
            encoding: "pcm_s16le",
            sample_rate: rate,
          },
          generation_config: { speed, ...(emotion && { emotion }) },
          add_timestamps: true,
        },
        "text"
      )
      const sound = []
      const words = []
      for (const block of events.split(/\r?\n\r?\n/)) {
        const data = block
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trim())
          .join("")
        if (!data.startsWith("{")) continue
        const event = JSON.parse(data)
        if (event.type === "error")
          throw Error(clean(event.message || event.title, 200))
        if (event.type === "chunk")
          sound.push(Buffer.from(event.data, "base64"))
        const times = event.type === "timestamps" && event.word_timestamps
        if (times)
          times.words.forEach((word, i) =>
            words.push({ text: word, start: times.start[i], end: times.end[i] })
          )
      }
      const pcm = Buffer.concat(sound)
      return {
        sound: pcm.length ? wrap(pcm, rate) : pcm,
        words: words.length ? words : undefined,
        speed: 1,
      }
    },
  },
  deepgram: {
    name: "Deepgram",
    about: "Clear, inexpensive voices in seven languages.",
    base: "https://api.deepgram.com",
    keys: "https://console.deepgram.com",
    header: (key) => ({ Authorization: "Token " + key }),
    // Here every voice is a model of its own.
    models: [],
    plain: true,
    limit: 2000,
    async voices(call) {
      // The list of voices is public, so ask for something that needs the key.
      await call("/v1/projects")
      const { tts = [] } = await call("/v1/models")
      return tts
        .filter((v) => v.architecture === "aura-2")
        .map((v) => ({
          key: v.canonical_name,
          name: clean(v.metadata?.display_name ?? v.name),
          language: language(
            v.languages?.find((l) => l.includes("-")) ?? v.languages?.[0]
          ),
        }))
    },
    async speak(call, { key, text, speed }) {
      // Only these two have a speed, in steps of 0.05.
      const own = /-(en|es)$/.test(key) ? Math.round(speed * 20) / 20 : 1
      const sound = await call(
        "/v1/speak?" +
          new URLSearchParams({
            model: key,
            encoding: "linear16",
            container: "wav",
            sample_rate: "48000",
            ...(own !== 1 && { speed: String(own) }),
          }),
        { text },
        "sound"
      )
      return { sound, speed: speed / own }
    },
  },
}
const isCloud = (id) => Object.hasOwn(services, String(id).split("/")[0])

function explain(error, name) {
  const { status } = error
  if (status === 401 || status === 403)
    return `${name} refused the API key. Check the key, and that it may use text to speech.`
  if (status === 402)
    return `${name} says this account has no credit left, or its plan doesn’t include this voice.`
  if (status === 429)
    return `${name} is limiting requests, or the account’s quota is used up. Wait a moment, then try again.`
  if (status >= 500) return `${name} has a problem right now. Try again later.`
  if (error.name === "TimeoutError") return `${name} didn’t answer in time.`
  if (error.cause?.code || error.message === "fetch failed")
    return `Couldn’t reach ${name}. Check your internet connection.`
  return `${name}: ${clean(error.message || "The request failed.", 240)}`
}
// Services put their reason in different places.
function reason(text) {
  try {
    const data = JSON.parse(text)
    const found =
      data.detail?.message ??
      data.detail?.[0]?.msg ??
      data.error?.message ??
      data.message ??
      data.err_msg ??
      data.title ??
      data.detail
    return typeof found === "string" ? found : ""
  } catch {
    return ""
  }
}

function createVoiceServices({ dir, vault, bases = {} }) {
  const file = join(dir, "voice-services.json")
  let writing = Promise.resolve()
  async function read() {
    try {
      const saved = JSON.parse(await fs.readFile(file, "utf8"))
      return saved && typeof saved === "object" ? saved : {}
    } catch (error) {
      if (error.code === "ENOENT") return {}
      throw Error("Couldn’t read your saved voice services.", { cause: error })
    }
  }
  const change = (task) =>
    (writing = writing
      .catch(() => {})
      .then(async () => {
        const all = await read()
        const result = await task(all)
        const temp = file + "." + randomUUID() + ".tmp"
        try {
          await fs.writeFile(temp, JSON.stringify(all, null, 2), {
            flag: "wx",
            mode: 0o600,
          })
          await fs.rename(temp, file)
        } finally {
          await fs.rm(temp, { force: true })
        }
        return result
      }))
  const service = (id) => {
    if (!Object.hasOwn(services, id)) throw Error("Choose a voice service.")
    return services[id]
  }
  const modelOf = (id, wanted) => {
    const { models } = services[id]
    return (models.find((m) => m.id === wanted) ?? models[0])?.id
  }
  async function unseal(id, saved) {
    try {
      return await vault.decrypt(saved.sealed)
    } catch {
      throw Error(
        `Couldn’t unlock the API key for ${services[id].name}. Enter it again on the Audio page.`
      )
    }
  }
  const caller = (id, key, signal) => async (path, body, kind) => {
    const { base, header } = service(id)
    const limit = AbortSignal.timeout(body ? 180000 : 20000)
    const response = await fetch((bases[id] ?? base) + path, {
      method: body ? "POST" : "GET",
      headers: {
        ...header(key),
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
      // A redirect could carry the key to another host, so never follow one.
      redirect: "error",
    })
    if (!response.ok) {
      const text = (await response.text().catch(() => "")).slice(0, 4000)
      throw Object.assign(
        Error(reason(text) || "The request failed (" + response.status + ")."),
        { status: response.status }
      )
    }
    if (Number(response.headers.get("content-length")) > mostAudio)
      throw Error("The answer was too large.")
    if (kind === "sound") return Buffer.from(await response.arrayBuffer())
    return kind === "text" ? response.text() : response.json()
  }
  async function fetchVoices(id, key, signal) {
    try {
      const found = await service(id).voices(caller(id, key, signal))
      return found
        .filter((v) => /^[\w.:-]{1,120}$/.test(v.key ?? "") && v.name)
        .slice(0, maxVoices)
    } catch (error) {
      if (signal?.aborted) throw error
      throw Error(explain(error, service(id).name), { cause: error })
    }
  }
  const visible = (id, saved) => {
    const { name, about, keys, models, plain } = services[id]
    return {
      id,
      name,
      about,
      keys,
      models,
      delivery: !plain,
      connected: !!saved?.sealed,
      model: modelOf(id, saved?.model),
      voices: saved?.voices?.length ?? 0,
    }
  }
  const refreshing = new Map()
  // Look for new voices once a day, without holding anything up.
  function refresh(id, saved) {
    if (Date.now() - (saved.checked ?? 0) < day || refreshing.has(id)) return
    refreshing.set(
      id,
      unseal(id, saved)
        .then((key) => fetchVoices(id, key))
        .then((voices) =>
          change((all) => {
            if (all[id]?.sealed === saved.sealed)
              Object.assign(all[id], { voices, checked: Date.now() })
          })
        )
        .catch(() => {})
        .finally(() => refreshing.delete(id))
    )
  }
  return {
    async list() {
      const all = await read()
      return Object.keys(services).map((id) => visible(id, all[id]))
    },
    // A new key is only kept if the service accepts it.
    async save(id, { key, model } = {}) {
      const { name } = service(id)
      const typed = typeof key === "string" ? key.trim() : ""
      if (/\s/.test(typed) || typed.length > 1024)
        throw Error("Check the API key.")
      if (typed) {
        const voices = await fetchVoices(id, typed)
        if (!voices.length) throw Error(name + " has no voices for this key.")
        const sealed = await vault.encrypt(typed)
        return change((all) => {
          all[id] = {
            model: modelOf(id, model ?? all[id]?.model),
            sealed,
            voices,
            checked: Date.now(),
          }
          return visible(id, all[id])
        })
      }
      return change((all) => {
        if (!all[id]?.sealed) throw Error("Enter your API key.")
        all[id].model = modelOf(id, model)
        return visible(id, all[id])
      })
    },
    remove: (id) =>
      change((all) => {
        service(id)
        delete all[id]
      }),
    async voices() {
      const all = await read()
      return Object.keys(services).flatMap((id) => {
        const saved = all[id]
        if (!saved?.sealed) return []
        refresh(id, saved)
        const { name, plain } = services[id]
        return (saved.voices ?? []).map((v) => ({
          id: id + "/" + v.key,
          name: v.name,
          language: v.language,
          quality: "",
          source: name,
          cloud: id,
          // Changing the model changes the sound, so it is recorded again.
          model: modelOf(id, saved.model),
          ...(!plain && { delivery: true, varies: true }),
        }))
      })
    },
    // Returns the sound, the word times if the service gives them, and the
    // speed that is still to be applied.
    async speak(voice, { text, speed = 1, delivery, take = 0, signal }) {
      const { name, limit, speak } = service(voice.cloud)
      const saved = (await read())[voice.cloud]
      if (!saved?.sealed)
        throw Error(`Add your ${name} API key on the Audio page.`)
      if (text.length > limit)
        throw Error(
          `${name} reads at most ${limit.toLocaleString("en")} characters at once. Split that line into two scenes.`
        )
      const key = await unseal(voice.cloud, saved)
      try {
        const result = await speak(caller(voice.cloud, key, signal), {
          model: voice.model,
          key: voice.id.slice(voice.cloud.length + 1),
          spoken: voice.language,
          text,
          speed,
          delivery,
          take,
        })
        if (result.sound.length < 100) throw Error("It sent no sound.")
        return result
      } catch (error) {
        if (signal?.aborted) throw error
        throw Error(explain(error, name), { cause: error })
      }
    },
  }
}

let shared
// The person's connections and voice services together. Only inside the app.
function voiceStore() {
  const { connections, keychainVault } = require("./connections.cjs")
  shared ??= createVoiceServices({
    dir: require("electron").app.getPath("userData"),
    vault: keychainVault(),
  })
  return { ...connections(), services: shared }
}

module.exports = {
  createVoiceServices,
  deliveries,
  isCloud,
  lettersToWords,
  voiceStore,
}
