// Local and custom API connections. Addresses and model names live in a plain
// file. Keys and custom header values are encrypted with the Mac's Keychain,
// decrypted only in the main process, and never sent to a window.
const fs = require("node:fs/promises")
const { join } = require("node:path")
const { randomBytes, randomUUID } = require("node:crypto")
const { crc32, deflateSync } = require("node:zlib")

const formats = ["openai", "anthropic"]
const auths = ["bearer", "x-api-key", "none"]
const connectionId = /^[a-f0-9]{8}$/
// "<connection>/<model>". Model names can hold slashes, colons, @ and spaces.
const modelRef = /^([a-f0-9]{8})\/([^\x00-\x1f\x7f]{1,200})$/
const localServers = [
  { name: "Ollama", port: 11434 },
  { name: "LM Studio", port: 1234 },
  { name: "llama.cpp", port: 8080 },
  { name: "llama.cpp", port: 9931 },
  { name: "Local server", port: 8000 },
]

function privateHost(host) {
  const name = host.replace(/^\[|\]$/g, "").toLowerCase()
  return (
    name === "localhost" ||
    name === "::1" ||
    /\.(localhost|local|lan|internal|home\.arpa)$/.test(name) ||
    /^(127|10)\.\d+\.\d+\.\d+$/.test(name) ||
    /^192\.168\.\d+\.\d+$/.test(name) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(name) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(name) ||
    /^f[cd][0-9a-f]{2}:/.test(name) ||
    !/[.:]/.test(name)
  )
}

// Accept what people paste: a bare host, a full endpoint or a trailing slash.
function normalizeURL(value) {
  let text = String(value || "").trim()
  if (!text) throw Error("Enter the server address.")
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const host = text.split(/[/:?#]/)[0]
    text = (privateHost(host) ? "http://" : "https://") + text
  }
  let url
  try {
    url = new URL(text)
  } catch {
    throw Error("That server address isn’t valid.")
  }
  if (!["http:", "https:"].includes(url.protocol))
    throw Error("Use an http or https address.")
  if (url.username || url.password)
    throw Error("Put the key in the API key field, not in the address.")
  url.hash = ""
  url.pathname = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/(chat\/completions|completions|messages|models|responses)$/, "")
  if (url.pathname === "/" || url.pathname === "") url.pathname = "/v1"
  return url.href.replace(/\/+$/, "")
}

function isLocal(baseURL) {
  return privateHost(new URL(baseURL).hostname)
}

function headerPairs(value) {
  const headers = {}
  for (const [name, content] of Object.entries(value || {})) {
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,80}$/.test(name))
      throw Error("Check the header names.")
    if (
      typeof content !== "string" ||
      content.length > 4096 ||
      /[\r\n\0]/.test(content)
    )
      throw Error("Check the value of the " + name + " header.")
    headers[name] = content
  }
  return headers
}

function requestHeaders({ format, auth }, { key, headers }) {
  return {
    ...(format === "anthropic" ? { "anthropic-version": "2023-06-01" } : {}),
    ...(key && auth === "bearer" ? { Authorization: "Bearer " + key } : {}),
    ...(key && auth === "x-api-key" ? { "x-api-key": key } : {}),
    ...headers,
  }
}

// A redirect could carry a key to another host, so never follow one.
const safeFetch = (url, options) =>
  fetch(url, { ...options, redirect: "error" })

function explain(error, baseURL) {
  const code = error?.cause?.code || error?.code
  const status = error?.statusCode ?? error?.status
  if (code === "ECONNREFUSED")
    return (
      "Nothing is listening at " +
      new URL(baseURL).host +
      ". Start the server, then try again."
    )
  if (code === "ENOTFOUND")
    return "Couldn’t find " + new URL(baseURL).hostname + "."
  if (error?.name === "TimeoutError" || code === "UND_ERR_HEADERS_TIMEOUT")
    return "The server didn’t answer in time."
  if (status === 401 || status === 403)
    return "The server refused the API key. Check it in Connections."
  if (status === 404)
    return "The server doesn’t have that address or model. Check both in Connections."
  if (status === 429)
    return "The server is limiting requests. Wait a moment, then try again."
  const message = String(error?.message || error || "Request failed.")
  return message.replace(/\s+/g, " ").slice(0, 300)
}

const flag = (value) => (typeof value === "boolean" ? value : undefined)
const size = (value) =>
  Number.isFinite(value) && value > 0 ? Math.round(value) : undefined

// Servers describe models differently. Read what is there and leave the rest
// undefined, which the app shows as unknown rather than guessing.
function describeModel(entry) {
  const id = String(entry?.id ?? entry?.key ?? entry?.name ?? "")
  if (!id || !modelRef.test("00000000/" + id)) return
  const inputs =
    entry.input_modalities ?? entry.architecture?.input_modalities ?? undefined
  const abilities = entry.capabilities
  const list = Array.isArray(abilities) ? abilities : undefined
  return {
    id,
    vision:
      flag(entry.vision) ??
      flag(abilities?.vision) ??
      (Array.isArray(inputs) ? inputs.includes("image") : undefined) ??
      (list ? list.includes("vision") : undefined),
    tools:
      flag(abilities?.trained_for_tool_use) ??
      (Array.isArray(entry.supported_parameters)
        ? entry.supported_parameters.includes("tools")
        : undefined) ??
      (list ? list.includes("tools") : undefined),
    contextLength:
      size(entry.context_length) ??
      size(entry.max_model_len) ??
      size(entry.max_context_length) ??
      size(entry.meta?.n_ctx),
    efforts: Array.isArray(entry.reasoning?.efforts)
      ? entry.reasoning.efforts.filter((v) => /^[a-z]{1,12}$/.test(v))
      : undefined,
  }
}

async function getJSON(url, options = {}) {
  const response = await safeFetch(url, {
    signal: AbortSignal.timeout(options.timeout ?? 10000),
    headers: options.headers,
    method: options.body ? "POST" : "GET",
    body: options.body && JSON.stringify(options.body),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Object.assign(Error("HTTP " + response.status), {
      status: response.status,
    })
  }
  return response.json()
}

async function listModels(connection, secrets, timeout = 10000) {
  const headers = requestHeaders(connection, secrets)
  const data = await getJSON(connection.baseURL + "/models", {
    headers,
    timeout,
  })
  const entries = Array.isArray(data) ? data : (data?.data ?? data?.models)
  if (!Array.isArray(entries)) throw Error("The server sent no model list.")
  const models = entries.map(describeModel).filter(Boolean).slice(0, 1000)
  if (!isLocal(connection.baseURL)) return models
  // Ollama and LM Studio only report abilities on their own endpoints.
  const { origin } = new URL(connection.baseURL)
  const details = new Map()
  const known = await getJSON(origin + "/api/v1/models", {
    headers,
    timeout: 1500,
  }).catch(() => null)
  for (const entry of known?.models ?? known?.data ?? []) {
    const model = describeModel(entry)
    if (model) details.set(model.id, model)
  }
  if (!details.size && models.length <= 60) {
    const tags = await getJSON(origin + "/api/tags", {
      headers,
      timeout: 1500,
    }).catch(() => null)
    if (Array.isArray(tags?.models) && tags.models.length)
      await Promise.all(
        models.map(async ({ id }) => {
          const info = await getJSON(origin + "/api/show", {
            headers,
            timeout: 4000,
            body: { model: id },
          }).catch(() => null)
          if (!Array.isArray(info?.capabilities)) return
          const length = Object.entries(info.model_info ?? {}).find(([key]) =>
            key.endsWith(".context_length")
          )?.[1]
          details.set(id, {
            vision: info.capabilities.includes("vision"),
            tools: info.capabilities.includes("tools"),
            contextLength: size(length),
          })
        })
      )
  }
  return models.map((model) => {
    const extra = details.get(model.id)
    if (!extra) return model
    return {
      ...model,
      vision: model.vision ?? extra.vision,
      tools: model.tools ?? extra.tools,
      contextLength: model.contextLength ?? extra.contextLength,
    }
  })
}

async function discover(servers = localServers) {
  const found = await Promise.all(
    servers.map(async ({ name, port }) => {
      const baseURL = "http://127.0.0.1:" + port + "/v1"
      try {
        const data = await getJSON(baseURL + "/models", { timeout: 900 })
        const entries = data?.data ?? data?.models
        if (!Array.isArray(entries)) return
        return { name, baseURL, models: entries.length }
      } catch (error) {
        // It is running but wants a key.
        if ([401, 403].includes(error.status))
          return { name, baseURL, models: 0, locked: true }
      }
    })
  )
  return found.filter(Boolean)
}

// The AI SDK is ESM only and only needed once someone uses a connection.
async function languageModel(connection, secrets, modelId) {
  const headers = requestHeaders(connection, secrets)
  if (connection.format === "anthropic") {
    const { createAnthropic } = await import("@ai-sdk/anthropic")
    delete headers["anthropic-version"]
    const bearer = connection.auth === "bearer"
    delete headers.Authorization
    delete headers["x-api-key"]
    return createAnthropic({
      baseURL: connection.baseURL,
      ...(bearer
        ? { authToken: secrets.key || "none" }
        : { apiKey: secrets.key || "none" }),
      headers,
      fetch: safeFetch,
    })(modelId)
  }
  const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible")
  return createOpenAICompatible({
    name: "connection",
    baseURL: connection.baseURL,
    headers,
    includeUsage: true,
    fetch: safeFetch,
  }).chatModel(modelId)
}

function solidPNG([r, g, b], edge = 96) {
  const row = Buffer.alloc(edge * 3 + 1)
  for (let x = 0; x < edge; x++) row.set([r, g, b], 1 + x * 3)
  const raw = Buffer.concat(Array(edge).fill(row))
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const check = Buffer.alloc(4)
    check.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([length, body, check])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(edge, 0)
  header.writeUInt32BE(edge, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

const swatches = {
  red: [225, 30, 30],
  green: [20, 165, 60],
  blue: [25, 70, 230],
  yellow: [250, 220, 20],
}

// Try the two things editing depends on. A model that claims an ability but
// fails here would otherwise fail halfway through someone's video.
async function testModel(connection, secrets, modelId) {
  const { streamText, tool, jsonSchema } = await import("ai")
  const model = await languageModel(connection, secrets, modelId)
  const run = async (options) => {
    let failure
    const result = streamText({
      model,
      maxRetries: 0,
      maxOutputTokens: 2000,
      abortSignal: AbortSignal.timeout(120000),
      onError: ({ error }) => (failure = error),
      ...options,
    })
    await result.consumeStream({ onError: (error) => (failure ??= error) })
    if (failure) throw failure
    return result
  }
  const word = randomBytes(3).toString("hex")
  const called = await run({
    prompt: `Call the save_word tool with the word "${word}". Do not reply with text.`,
    tools: {
      save_word: tool({
        description: "Save one word.",
        inputSchema: jsonSchema({
          type: "object",
          properties: { word: { type: "string" } },
          required: ["word"],
          additionalProperties: false,
        }),
      }),
    },
  })
  const calls = await called.toolCalls
  const tools = calls.some(
    (call) => call.toolName === "save_word" && call.input?.word === word
  )
  // Text-only models often reject the request. That answers the question.
  const names = Object.keys(swatches)
  const color = names[randomBytes(1)[0] % names.length]
  const vision = await run({
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Which single colour fills this image? Answer with one word: red, green, blue or yellow.",
          },
          {
            type: "file",
            mediaType: "image/png",
            data: solidPNG(swatches[color]),
          },
        ],
      },
    ],
  })
    .then(async (result) => {
      const answer = (await result.text).toLowerCase()
      return (
        answer.includes(color) &&
        names.every((name) => name === color || !answer.includes(name))
      )
    })
    .catch(() => false)
  return { tools, vision }
}

function createConnections({ dir, vault }) {
  const file = join(dir, "connections.json")
  let writing = Promise.resolve()
  async function read() {
    try {
      const saved = JSON.parse(await fs.readFile(file, "utf8"))
      return Array.isArray(saved)
        ? saved.filter((c) => connectionId.test(c?.id))
        : []
    } catch (error) {
      if (error.code === "ENOENT") return []
      throw Error("Couldn’t read your saved connections.", { cause: error })
    }
  }
  async function write(all) {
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
  }
  const change = (task) =>
    (writing = writing
      .catch(() => {})
      .then(async () => {
        const all = await read()
        const result = await task(all)
        await write(all)
        return result
      }))
  async function unseal(connection) {
    if (!connection.sealed) return { key: "", headers: {} }
    try {
      return JSON.parse(await vault.decrypt(connection.sealed))
    } catch {
      throw Error(
        "Couldn’t unlock the API key for " +
          connection.name +
          ". Enter it again in Connections."
      )
    }
  }
  const visible = ({ sealed, ...connection }) => ({
    ...connection,
    hasKey: !!connection.hasKey,
    local: isLocal(connection.baseURL),
  })
  // Combine a form with what is already saved. The form never receives the
  // stored key, so a blank field means "keep it".
  async function draft(input) {
    const baseURL = normalizeURL(input.baseURL)
    const format = formats.includes(input.format) ? input.format : "openai"
    const auth = auths.includes(input.auth)
      ? input.auth
      : format === "anthropic"
        ? "x-api-key"
        : "bearer"
    const old =
      input.id &&
      (await read()).find((connection) => connection.id === input.id)
    if (input.id && !old) throw Error("That connection was removed.")
    // Never offer a saved key to a different server.
    const same = old && new URL(old.baseURL).origin === new URL(baseURL).origin
    const stored = same ? await unseal(old).catch(() => null) : null
    const typed = typeof input.key === "string" ? input.key.trim() : ""
    if (/[\r\n\0]/.test(typed) || typed.length > 8192)
      throw Error("Check the API key.")
    const secrets = {
      key: input.clearKey ? "" : typed || stored?.key || "",
      headers: input.headers
        ? headerPairs(input.headers)
        : (stored?.headers ?? {}),
    }
    if (auth === "none") secrets.key = ""
    if (
      (secrets.key || Object.keys(secrets.headers).length) &&
      new URL(baseURL).protocol === "http:" &&
      !isLocal(baseURL)
    )
      throw Error(
        "Use an https address. This one would send your key unencrypted."
      )
    return {
      connection: {
        id: old?.id ?? randomBytes(4).toString("hex"),
        name:
          String(input.name || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 60) || new URL(baseURL).host,
        format,
        auth,
        baseURL,
      },
      secrets,
    }
  }
  return {
    list: async () => (await read()).map(visible),
    discover,
    async models(input) {
      const { connection, secrets } = await draft(input)
      try {
        return await listModels(connection, secrets)
      } catch (error) {
        throw Error(explain(error, connection.baseURL), { cause: error })
      }
    },
    async test(input, modelId) {
      if (!modelRef.test("00000000/" + modelId)) throw Error("Choose a model.")
      const { connection, secrets } = await draft(input)
      try {
        return await testModel(connection, secrets, modelId)
      } catch (error) {
        throw Error(explain(error, connection.baseURL), { cause: error })
      }
    },
    async save(input) {
      const { connection, secrets } = await draft(input)
      const models = (Array.isArray(input.models) ? input.models : [])
        .slice(0, 200)
        .flatMap((model) => {
          if (!model?.id || !modelRef.test("00000000/" + model.id)) return []
          return [
            {
              id: String(model.id),
              vision: flag(model.vision),
              tools: flag(model.tools),
              contextLength: size(model.contextLength),
              efforts: Array.isArray(model.efforts)
                ? model.efforts.filter((v) => /^[a-z]{1,12}$/.test(v))
                : undefined,
            },
          ]
        })
      if (!models.length) throw Error("Choose at least one model.")
      const secret = secrets.key || Object.keys(secrets.headers).length
      const saved = {
        ...connection,
        models,
        hasKey: !!secrets.key,
        headerNames: Object.keys(secrets.headers),
        ...(secret && { sealed: await vault.encrypt(JSON.stringify(secrets)) }),
      }
      return change((all) => {
        const index = all.findIndex((item) => item.id === saved.id)
        if (index === -1) all.push(saved)
        else all.splice(index, 1, saved)
        return visible(saved)
      })
    },
    remove: (id) =>
      change((all) => {
        const index = all.findIndex((item) => item.id === id)
        if (index !== -1) all.splice(index, 1)
      }),
    // The voices a speech model offers. Main process only, like resolve.
    async speechVoices(ref) {
      const { connection, secrets } = await this.resolve(ref)
      const data = await getJSON(connection.baseURL + "/audio/voices", {
        headers: requestHeaders(connection, secrets),
        timeout: 2500,
      }).catch(() => null)
      const names = (Array.isArray(data) ? data : (data?.voices ?? []))
        .map((v) => String(v?.id ?? v?.name ?? v))
        .filter((name) => /^[^\x00-\x1f\x7f#]{1,80}$/.test(name))
      return names.length
        ? names.slice(0, 100)
        : ["alloy", "ash", "coral", "echo", "nova", "sage"]
    },
    // Read text aloud with a speech model. Returns the sound file.
    async speech(ref, { voice, text, speed, signal }) {
      const { connection, secrets, model } = await this.resolve(ref)
      try {
        const timeout = AbortSignal.timeout(180000)
        const response = await safeFetch(connection.baseURL + "/audio/speech", {
          method: "POST",
          headers: {
            ...requestHeaders(connection, secrets),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: model.id,
            voice,
            input: text,
            speed,
            response_format: "wav",
          }),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        })
        if (!response.ok) {
          await response.body?.cancel()
          throw Object.assign(Error("HTTP " + response.status), {
            status: response.status,
          })
        }
        const sound = Buffer.from(await response.arrayBuffer())
        if (sound.length < 100 || sound.length > 200 * 1024 * 1024)
          throw Error("The server sent no sound.")
        return sound
      } catch (error) {
        throw Error(explain(error, connection.baseURL), { cause: error })
      }
    },
    // Main process only. Never expose this over IPC.
    async resolve(ref) {
      const match = modelRef.exec(ref || "")
      const all = await read()
      // Never pick a server for the user. Their footage notes and prompts go
      // wherever this points.
      if (!match) throw Error("Choose a model from one of your connections.")
      const connection = all.find((item) => item.id === match[1])
      if (!connection)
        throw Error("That connection was removed. Choose another model.")
      const id = match[2]
      return {
        connection,
        secrets: await unseal(connection),
        model: connection.models.find((item) => item.id === id) ?? { id },
      }
    },
  }
}

// macOS keeps the encryption key in the Keychain under this app's name.
function keychainVault() {
  const { safeStorage } = require("electron")
  return {
    async encrypt(text) {
      if (!(await safeStorage.isAsyncEncryptionAvailable()))
        throw Error("The Mac Keychain is locked. Unlock it, then try again.")
      return (await safeStorage.encryptStringAsync(text)).toString("base64")
    },
    async decrypt(sealed) {
      const { result } = await safeStorage.decryptStringAsync(
        Buffer.from(sealed, "base64")
      )
      return result
    },
  }
}

let shared
function connections() {
  return (shared ??= createConnections({
    dir: require("electron").app.getPath("userData"),
    vault: keychainVault(),
  }))
}

module.exports = {
  connections,
  createConnections,
  describeModel,
  discover,
  explain,
  isLocal,
  keychainVault,
  languageModel,
  listModels,
  modelRef,
  normalizeURL,
  testModel,
}
