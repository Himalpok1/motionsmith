// Lets the user's own iPhone send prompts to this Mac and watch the results.
// Off until it is turned on in Settings. Everything travels over TLS with a
// certificate made on this Mac. The pairing code carries its fingerprint, so
// the phone talks to this Mac only. Every request but pairing needs a key that
// only paired phones have, and the phone can't loosen agent permissions.
const { createServer } = require("node:https")
const { createWriteStream, promises: fs } = require("node:fs")
const { hostname, networkInterfaces } = require("node:os")
const { join, basename } = require("node:path")
const { pipeline } = require("node:stream/promises")
const { Readable } = require("node:stream")
const { execFile } = require("node:child_process")
const { promisify } = require("node:util")
const {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
  X509Certificate,
} = require("node:crypto")
const { atomic, mediaName, videoAssets } = require("./projects.cjs")
const { threadFor } = require("./agent-workspace.cjs")
const { streamMedia } = require("./media.cjs")
const { agentNames } = require("./agent-names.cjs")
const { progress, listen } = require("./progress.cjs")
const { actions } = require("./phone-actions.cjs")

const usualPort = 47615
const codeLife = 10 * 60 * 1000
const { pause } = require("./waiting.cjs")
const maxUpload = 20 * 1024 ** 3
// Room the Mac keeps for itself, and how long an unsent file waits.
const spare = 2 * 1024 ** 3
const uploadLife = 3 * 24 * 60 * 60 * 1000
// What this side can do. The iPhone app compares it with what it needs, so an
// older half says which one to update instead of failing in odd ways.
const bridge = 2
const digest = (text) => createHash("sha256").update(text).digest("hex")
const uuid = /^[a-f0-9-]{36}$/i

class Refused extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

// Home Wi-Fi first, then the name that survives a new address, then a VPN
// such as Tailscale, which also works away from home.
function addresses(found = networkInterfaces(), name = hostname()) {
  const all = Object.values(found)
    .flat()
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address)
    .filter((a) => !a.startsWith("169.254."))
  const vpn = (a) => {
    const [first, second] = a.split(".").map(Number)
    return first === 100 && second >= 64 && second < 128
  }
  return [
    ...all.filter((a) => !vpn(a)),
    ...(/\.local$/i.test(name) ? [name] : []),
    ...all.filter(vpn),
  ]
}

// The same short title that the window gives a new video.
function workingTitle(text, assets) {
  const subject = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
  const short =
    subject.length > 54 ? subject.slice(0, 55).replace(/\s+\S*$/, "") : subject
  return short.slice(0, 54) || assets[0]?.name || "Untitled video"
}

const pick = (from, keys) =>
  Object.fromEntries(
    keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]])
  )
const shownJob = (state) => ({
  ...pick(state, [
    "threadId",
    "ownerId",
    "provider",
    "activity",
    "text",
    "started",
    "queued",
    "approval",
    "requestId",
    "rules",
    "batchRequest",
    "questions",
    "plan",
    "exporting",
    "waiting",
    "preparing",
    "processing",
    "percent",
    "retryStatus",
  ]),
  steps: state.steps?.slice(-8),
})
const shownMessage = (m) => ({
  role: m.role === "assistant" ? "assistant" : "user",
  text: m.text,
  provider: m.provider,
  step: m.step,
  // Tells the phone that a message arrived, also when the answer got lost.
  request: m.request,
  assets: m.assets
    .filter((a) => !a.quote)
    .map((a) =>
      pick(a, [
        "id",
        "name",
        "mime",
        "duration",
        "url",
        "media",
        "style",
        "styleId",
        "reference",
        "note",
        "range",
        "scope",
        "width",
        "height",
      ])
    ),
  saved: m.saved,
})
// Like on the Mac, a thread is called after its first message until it is named.
const threadTitle = (t) =>
  t.threadTitle ||
  t.messages[0]?.text.replace(/\s+/g, " ").trim().slice(0, 54) ||
  "New thread"

async function phone({
  app,
  powerSaveBlocker,
  desk,
  preferences,
  tell,
  update,
  testing,
}) {
  const { call, jobs } = desk
  // Tests stay on this Mac, except when a real iPhone takes part.
  const alone = testing && !process.env.CHOP_PHONE_LAN
  const folder = join(app.getPath("userData"), "phone")
  const file = join(folder, "phone.json")
  const uploadFolder = join(folder, "uploads")
  const saved = await fs
    .readFile(file, "utf8")
    .then(JSON.parse)
    .catch(() => ({}))
  const build = {
    version: app.getVersion(),
    build: require("./package.json").build ?? "development",
    bridge,
  }
  const settings = {
    enabled: saved.enabled === true,
    port: Number.isInteger(saved.port) ? saved.port : testing ? 0 : usualPort,
    devices: Array.isArray(saved.devices) ? saved.devices : [],
  }
  let server, fingerprint, problem
  let pairing
  const uploads = new Map()
  const errors = new Map()
  const recordings = new Map()
  const posters = new Map()

  async function store() {
    await fs.mkdir(folder, { recursive: true, mode: 0o700 })
    await atomic(file, settings)
    await fs.chmod(file, 0o600)
  }

  // Phones wait on one request until something changes.
  const boot = randomUUID().slice(0, 8)
  const revisions = new Map()
  let revision = 1
  let libraryRevision = 1
  // The last change that wasn't about a single video.
  let wholeRevision = 1
  // Pages on the phone that only care about one of these watch its number.
  const parts = { media: 0, styles: 0, settings: 0 }
  const outcomes = new Map()
  const waiting = new Set()
  function touch(id, library = true, part) {
    revision++
    if (part) parts[part] = revision
    if (library) {
      libraryRevision = revision
      if (id) revisions.set(id, revision)
      else wholeRevision = revision
    }
    for (const wake of [...waiting]) wake()
  }
  let blocker
  function stayAwake() {
    const busy = !!server && (jobs.size > 0 || recordings.size > 0)
    if (busy && blocker === undefined)
      blocker = powerSaveBlocker.start("prevent-app-suspension")
    else if (!busy && blocker !== undefined) {
      powerSaveBlocker.stop(blocker)
      blocker = undefined
    }
  }
  listen((id, state, part) => {
    if (part && part !== "library") return touch(undefined, false, part)
    // Files in a message join the project's media.
    if (!state || state.created || state.conversation)
      parts.media = revision + 1
    if (state?.exporting) outcomes.delete(id)
    else if (state?.exportError || state?.exported || state?.ready)
      outcomes.set(id, {
        state: !state.exportError
          ? "ready"
          : state.exportError === "Export cancelled"
            ? "cancelled"
            : "failed",
        message: state.exportError,
        at: Date.now(),
      })
    const error = state?.error ?? state?.exportError ?? state?.processingError
    if (error && error !== "Stopped" && error !== "Export cancelled")
      errors.set(id, { threadId: state.threadId, message: error })
    else if (state && !state.named) errors.delete(id)
    const quiet =
      state &&
      !state.message &&
      !state.conversation &&
      !state.created &&
      !state.named &&
      !state.preview &&
      !state.exported &&
      !state.ready &&
      !state.released &&
      !error
    touch(id, !quiet)
    // The job leaves the list just after its last update.
    setImmediate(() => {
      stayAwake()
      if (!jobs.has(id)) touch(id, false)
    })
  })

  const library = async () => {
    if (!desk.getLibrary()) await call("open")
    return desk.getLibrary()
  }
  const recordOf = async (id) => {
    const record = uuid.test(id) && (await library()).records.get(id)
    if (!record) throw new Refused(404, "That video is no longer on the Mac.")
    return record
  }
  const hasCut = (v) =>
    Boolean(v.duration && v.revision && v.revision !== v.generated)

  // The rows that changed since the phone last looked, if that says it all.
  function newer(known) {
    const [from, number] = (known ?? "").split(":")
    return from === boot && Number(number) >= wholeRevision
      ? Number(number)
      : undefined
  }
  const exportState = (job) => ({
    state: job.waiting ? "queued" : job.preparing ? "preparing" : "rendering",
    percent: job.percent ?? 0,
  })
  async function overview(knownLibrary, patches) {
    const all = await library()
    const chosen = preferences()
    const tag = boot + ":" + libraryRevision
    const state = {
      revision: boot + ":" + revision,
      library: tag,
      mac: hostname().replace(/\..*$/, ""),
      addresses: addresses(),
      port: server?.address()?.port,
      app: build,
      root: digest(all.root).slice(0, 16),
      parts,
      ready: !!chosen,
      agent: chosen && {
        provider: chosen.provider,
        model: chosen.labels?.[chosen.model] ?? chosen.model,
        permissions: chosen.permissions,
        slug: chosen.model,
        choices: chosen.choices ?? [],
        older: chosen.older ?? [],
        labels: chosen.labels ?? {},
        effort: chosen.reasoning?.effort ?? "",
        efforts: chosen.reasoning?.options ?? [],
        usual: chosen.reasoning?.defaultEffort ?? "",
      },
      jobs: Object.fromEntries(
        [...jobs].map(([id, job]) => [id, shownJob(job.state)])
      ),
      errors: Object.fromEntries(errors),
      recordings: Object.fromEntries(recordings),
      exports: {
        ...Object.fromEntries(outcomes),
        ...Object.fromEntries(
          [...jobs]
            .filter(([, job]) => job.state.exporting)
            .map(([id, job]) => [id, exportState(job.state)])
        ),
      },
    }
    if (knownLibrary === tag) return state
    const archived = new Set(chosen?.archived ?? [])
    const hidden = new Set(chosen?.archivedProjects ?? [])
    const row = (v) => ({
      ...pick(v, [
        "id",
        "title",
        "project",
        "time",
        "duration",
        "width",
        "height",
        "revision",
      ]),
      cut: hasCut(v),
      archived: archived.has(v.id) || hidden.has(all.pools.get(v.project)?.key),
      changed: boot + ":" + (revisions.get(v.id) ?? 0),
    })
    const since = patches ? newer(knownLibrary) : undefined
    if (since !== undefined) {
      const ids = [...revisions]
        .filter(([, changed]) => changed > since)
        .map(([id]) => id)
      return {
        ...state,
        patch: {
          videos: ids.flatMap((id) =>
            all.records.has(id) ? [row(all.records.get(id).video)] : []
          ),
          removed: ids.filter((id) => !all.records.has(id)),
        },
      }
    }
    return {
      ...state,
      projects: [...all.pools]
        .filter(([name, pool]) => name && !hidden.has(pool.key))
        .map(([name]) => name)
        .sort((a, b) => a.localeCompare(b)),
      archivedProjects: [...all.pools]
        .filter(([name, pool]) => name && hidden.has(pool.key))
        .map(([name]) => name),
      videos: all.list().videos.map(row),
    }
  }

  async function changes(url, request) {
    const since = url.searchParams.get("since")
    if (since === boot + ":" + revision)
      await pause(request.socket, waiting, testing ? 1500 : 25000)
    return overview(
      url.searchParams.get("library"),
      url.searchParams.has("patch")
    )
  }

  async function detail(id, threadId = id) {
    const record = await recordOf(id)
    const { video } = record
    const thread = threadFor(video, threadId)
    if (!thread) throw new Refused(404, "That thread is no longer on the Mac.")
    const movie =
      jobs.has(id) || !hasCut(video)
        ? null
        : await desk.rendered(id).catch(() => null)
    const board = await call("storyboard", id).catch(() => null)
    return {
      id,
      threadId,
      title: video.title,
      changed: boot + ":" + (revisions.get(id) ?? 0),
      threads: [video, ...(video.threads ?? [])].map((t) => ({
        id: t.id,
        title: threadTitle(t),
      })),
      messages: thread.messages.map(shownMessage),
      movie: movie?.key,
      agent: preferences() && shownAgent(agentFor(id, thread)),
      damaged: thread.damaged,
      // What the timeline can use, once each.
      footage: [
        ...new Map(
          videoAssets(video)
            .filter(
              (a) =>
                a.media &&
                !a.reference &&
                /^(image|video|audio)\//.test(a.mime ?? "")
            )
            .map((a) => [
              a.media,
              pick(a, ["id", "name", "mime", "media", "duration", "hasAudio"]),
            ])
        ).values(),
      ],
      storyboard: board
        ? {
            key: board.key,
            approved: board.approved,
            duration: board.duration,
            look: board.board.look,
            voice: board.board.voice,
            board: board.board,
            seconds: board.seconds,
            scenes: board.board.scenes.map((s, i) => ({
              id: s.id,
              say: s.say,
              show: s.show,
              look: s.look,
              seconds: board.seconds[i],
            })),
          }
        : undefined,
    }
  }

  // The model a thread uses is decided here, once, the way the window does it:
  // what was picked for the thread, then who answered last, then the default.
  function agentFor(id, thread) {
    const chosen = preferences()
    if (!chosen)
      throw new Refused(503, "Cast Rapid is still starting. Try again.")
    const { permissions, agents = {} } = chosen
    const address = id && (thread.id === id ? id : `thread/${id}/${thread.id}`)
    const picked = agents.threads?.[address]
    if (picked) return { ...picked, permissions }
    const last = thread?.messages.at(-1)?.provider
    const provider = agentNames.includes(last) ? last : chosen.provider
    const usual = agents.providers?.[provider]
    if (usual) return { ...usual, permissions }
    const same = provider === chosen.provider
    return {
      provider,
      model: same ? chosen.model : "",
      label: same ? (chosen.labels?.[chosen.model] ?? chosen.model) : "",
      effort: same ? (chosen.reasoning?.effort ?? "") : "",
      permissions,
    }
  }
  const shownAgent = ({ provider, model, label, effort }) => ({
    provider,
    slug: model,
    model: label || model,
    effort,
  })
  // What someone read before they tapped Send is what has to answer.
  function agreed(body, agent) {
    const { agent: seen } = body
    if (
      seen &&
      (seen.provider !== agent.provider || (seen.slug ?? "") !== agent.model)
    )
      throw new Refused(
        409,
        "The model for this thread was changed on your Mac. Check it, then send again.",
        "agent"
      )
    return agent
  }
  const ask = (id, { provider, permissions, model, effort }, threadId) =>
    call("ask", id, provider, permissions, model, effort, threadId)

  function attachments(items = []) {
    if (!Array.isArray(items) || items.length > 50)
      throw new Refused(400, "Too many files.")
    const sources = {}
    // Each is a token, or a token with how the file is meant to be used.
    const names = items.map((item) => item?.upload ?? item)
    const assets = names.map((name, i) => {
      const upload = uploads.get(name)
      if (!upload)
        throw new Refused(410, "An attached file is gone. Attach it again.")
      const { reference, note } = items[i]
      const use = {
        reference: reference === true,
        note: typeof note === "string" ? note.slice(0, 2000) : "",
      }
      const id = randomUUID()
      // A style, a moment or another video keeps its own description.
      if (upload.asset)
        return {
          ...upload.asset,
          ...(upload.asset.media || upload.asset.download || upload.asset.mime
            ? use
            : {}),
          id,
        }
      sources[id] = { path: upload.path }
      return { id, name: upload.name, mime: upload.mime, ...use }
    })
    const targets = names.flatMap((name) => uploads.get(name).targets ?? [])
    const finish = () => release(names)
    return { sources, assets, finish, targets }
  }
  // Files wait in a folder with a note beside each, so a restart of the Mac app
  // doesn't lose what someone is still writing about.
  const noteOf = (token) => join(uploadFolder, token + ".json")
  async function remember(token, upload) {
    uploads.set(token, { ...upload, time: Date.now() })
    await fs.mkdir(uploadFolder, { recursive: true, mode: 0o700 })
    await atomic(noteOf(token), { ...uploads.get(token), path: undefined })
  }
  async function release(tokens) {
    for (const token of tokens) {
      if (!uuid.test(token)) continue
      uploads.delete(token)
      await fs.rm(join(uploadFolder, token), { force: true })
      await fs.rm(noteOf(token), { force: true })
    }
  }
  const arriving = new Set()
  async function sweepUploads() {
    await release(
      [...uploads]
        .filter(([, u]) => Date.now() - u.time > uploadLife)
        .map(([token]) => token)
    )
    // Parts of files that never finished.
    for (const name of await fs.readdir(uploadFolder).catch(() => [])) {
      const token = name.replace(/\.json$/, "")
      if (!uploads.has(token) && !arriving.has(token))
        await fs.rm(join(uploadFolder, name), { force: true })
    }
  }
  async function loadUploads() {
    for (const name of await fs.readdir(uploadFolder).catch(() => [])) {
      const token = name.replace(/\.json$/, "")
      if (!name.endsWith(".json") || !uuid.test(token)) continue
      const note = await fs
        .readFile(join(uploadFolder, name), "utf8")
        .then(JSON.parse)
        .catch(() => null)
      if (!note || !Number.isFinite(note.time)) continue
      const path = join(uploadFolder, token)
      if (!note.asset && !(await fs.lstat(path).catch(() => null))?.isFile())
        continue
      uploads.set(token, note.asset ? note : { ...note, path })
    }
    await sweepUploads()
  }
  // Something the Mac fetched itself, such as a video from a link.
  attachments.keep = async (asset, targets) => {
    const token = randomUUID()
    await remember(token, { asset, targets })
    return token
  }
  // Styles, saved assets, library media, moments and other videos that a
  // message mentions. The phone names them and the Mac looks them up.
  async function mentions(body) {
    const all = await library()
    const some = (key) =>
      (Array.isArray(body[key]) ? body[key] : []).slice(0, 50)
    const gone = () => {
      throw new Refused(410, "Something you added is no longer on the Mac.")
    }
    const base = () => ({ id: randomUUID(), reference: false, note: "" })
    const assets = []
    if (some("styles").length) {
      const styles = [...(await call("styles")), ...(await call("looks"))]
      for (const { id, name } of some("styles")) {
        const style = styles.find((s) => (id ? s.id === id : s.name === name))
        if (!style) gone()
        assets.push({
          ...base(),
          name: style.name,
          style: true,
          styleId: style.id,
          instructions: style.detail,
        })
      }
    }
    for (const id of some("assets")) {
      const asset = all.styleAssets?.get(id) ?? gone()
      assets.push({
        ...base(),
        name: asset.name,
        origin: asset.style.title,
        scope: { kind: "asset", id },
      })
    }
    for (const { key, media, reference, note } of some("media")) {
      const pool = all.mediaList().find((p) => p.key === key)
      const item = pool?.items.find((a) => a.media === media) ?? gone()
      assets.push({
        ...item,
        ...base(),
        poolKey: key,
        reference: reference === true,
        note: typeof note === "string" ? note.slice(0, 2000) : "",
      })
    }
    const archived = new Set(preferences()?.archived ?? [])
    const targets = new Set()
    for (const id of some("videos")) {
      const record = all.records.get(id) ?? gone()
      targets.add(id)
      assets.push({
        ...base(),
        name: record.video.title,
        scope: { kind: "video", id },
      })
    }
    for (const name of some("projects")) {
      const pool = (name && all.pools.get(name)) || gone()
      for (const [id, { video }] of all.records)
        if (video.project === name && !archived.has(id)) targets.add(id)
      assets.push({ ...base(), name, scope: { kind: "project", id: pool.key } })
    }
    for (const { start, end, revision } of some("moments")) {
      if (![start, end].every(Number.isFinite) || start < 0 || end < start)
        throw new Refused(400, "Check the chosen moment.")
      const clock = (n) =>
        String(Math.floor(n / 60)).padStart(2, "0") +
        ":" +
        (n % 60).toFixed(1).padStart(4, "0")
      assets.push({
        ...base(),
        name: end > start ? clock(start) + " – " + clock(end) : clock(start),
        range: { start, end, revision: String(revision ?? "") },
      })
    }
    return { assets, targets }
  }
  const mentioned = [
    "styles",
    "assets",
    "media",
    "videos",
    "projects",
    "moments",
  ]
  function written(body) {
    const text = typeof body.text === "string" ? body.text.trim() : ""
    if (text.length > 100000)
      throw new Refused(413, "That message is too long.")
    if (!text && ![...mentioned, "uploads"].some((key) => body[key]?.length))
      throw new Refused(400, "Write a message first.")
    return text
  }

  // A phone that lost its connection asks again with the same number. The
  // number is saved with the message, so the answer is the same even after a
  // restart, and only a step that never happened is done.
  const running = new Map()
  const begun = new Set()
  function once(request, find, work) {
    if (!uuid.test(request ?? "")) return work()
    if (!running.has(request)) {
      const result = (async () => (await find()) ?? work())()
      running.set(request, result)
      const done = () => running.delete(request)
      result.then(done, done)
    }
    return running.get(request)
  }
  async function begin(id, agent, threadId, request) {
    await ask(id, agent, threadId)
    if (request) begun.add(request)
  }
  // Saved, but the agent never heard about it.
  async function resume(id, thread, request) {
    if (
      begun.has(request) ||
      jobs.has(id) ||
      thread.messages.at(-1)?.request !== request
    )
      return
    await begin(id, agentFor(id, thread), thread.id, request)
  }
  const requestOf = (body) =>
    typeof body.request === "string" && uuid.test(body.request)
      ? body.request
      : undefined

  const create = (body) =>
    once(
      requestOf(body),
      async () => {
        const all = await library()
        for (const { video } of all.records.values())
          if (video.messages[0]?.request === body.request) {
            await resume(video.id, video, body.request)
            return { id: video.id }
          }
      },
      () => make(body)
    )
  async function make(body) {
    const all = await library()
    const text = written(body)
    const project = typeof body.project === "string" ? body.project : ""
    if (project && !all.pools.has(project))
      throw new Refused(404, "That project is no longer on the Mac.")
    const agent = agreed(body, agentFor())
    const added = await mentions(body)
    const { sources, assets, finish, targets } = attachments(body.uploads)
    assets.push(...added.assets)
    for (const target of targets) added.targets.add(target)
    const id = randomUUID()
    const video = await call(
      "save",
      {
        id,
        title: workingTitle(text, assets),
        project,
        time: Date.now(),
        messages: [
          {
            role: "user",
            provider: agent.provider,
            text,
            assets,
            request: requestOf(body),
            step: body.plan === true ? "storyboard" : undefined,
            brief:
              typeof body.brief === "string" && body.brief
                ? body.brief.slice(0, 4000)
                : undefined,
            ...(added.targets.size && { targets: [...added.targets] }),
          },
        ],
      },
      sources
    )
    await finish()
    progress(id, { created: video, released: true })
    await begin(id, agent, id, requestOf(body))
    name(id, id, agent)
    return { id }
  }
  function name(id, threadId, { provider, model }) {
    void desk
      .suggestTitle({
        id,
        threadId,
        provider,
        model: provider === "api" ? model : "",
        video: true,
        thread: true,
      })
      .catch(() => {})
  }

  const send = (id, body, step) =>
    once(
      requestOf(body),
      async () => {
        const { video } = await recordOf(id)
        const thread = [video, ...(video.threads ?? [])].find((t) =>
          t.messages.some((m) => m.request === body.request)
        )
        if (!thread) return
        await resume(id, thread, body.request)
        return { id, threadId: thread.id }
      },
      () => deliver(id, body, step)
    )
  async function deliver(id, body, step) {
    const all = await library()
    const record = await recordOf(id)
    const fresh = body.newThread === true
    const threadId = fresh ? randomUUID() : (body.threadId ?? id)
    const thread = fresh
      ? { id: threadId, messages: [] }
      : threadFor(record.video, threadId)
    if (!thread) throw new Refused(404, "That thread is no longer on the Mac.")
    if (thread.damaged)
      throw new Refused(
        409,
        `Line ${thread.damaged.line} of this conversation can’t be read. Recover the other messages first.`,
        "damaged"
      )
    const text = written(body)
    const added = await mentions(body)
    const { sources, assets, finish, targets: kept } = attachments(body.uploads)
    assets.push(...added.assets)
    for (const target of kept)
      if (all.records.has(target)) added.targets.add(target)
    added.targets.delete(id)
    // A follow-up keeps working on the videos that were chosen before.
    const last = thread.messages.findLast((m) => m.role !== "assistant")
    const targets = added.targets.size
      ? [...added.targets]
      : last?.targets?.filter((t) => all.records.has(t))
    const message = {
      text,
      assets,
      step,
      request: requestOf(body),
      ...(targets?.length && { targets }),
    }
    const job = jobs.get(id)
    if (job) {
      if (!job.deliver || job.state.threadId !== threadId)
        throw new Refused(409, "This video is busy. Wait for it to finish.")
      const { inputId } = job.state
      const pass = (mode) =>
        job.deliver({ id, inputId, message, mode }, sources)
      // Like on the Mac, the agent hears it now if it can, or next.
      const sent =
        (body.mode !== "queue" && (await pass("steer").catch(() => false))) ||
        (await pass("queue"))
      if (!sent)
        throw new Refused(
          409,
          "The agent is just starting or finishing. Try again in a moment."
        )
      if (message.request) begun.add(message.request)
      await finish()
      return { id, threadId }
    }
    const agent = agreed(body, agentFor(id, thread))
    const messages = [
      ...thread.messages,
      { ...message, role: "user", provider: agent.provider },
    ]
    const { video } = record
    const next = await call(
      "save",
      {
        ...video,
        threadId,
        time: Date.now(),
        ...(threadId === id
          ? { messages }
          : {
              threads: fresh
                ? [
                    ...(video.threads ?? []),
                    { id: threadId, messages, time: Date.now() },
                  ]
                : video.threads.map((t) =>
                    t.id === threadId ? { ...t, messages } : t
                  ),
            }),
      },
      sources
    )
    await finish()
    progress(id, {
      threadId,
      conversation: threadFor(next, threadId).messages,
      released: true,
    })
    await begin(id, agent, threadId, message.request)
    return { id, threadId }
  }

  const approved = new Set()
  async function approveStoryboard(id, body) {
    const { video } = await recordOf(id)
    const request = requestOf(body)
    // It is being recorded, or the video was already asked for.
    if (
      request &&
      (approved.has(request) ||
        [video, ...(video.threads ?? [])].some((t) =>
          t.messages.some((m) => m.request === request)
        ))
    )
      return { id }
    if (jobs.has(id) || recordings.has(id))
      throw new Refused(409, "This video is busy. Wait for it to finish.")
    const show = (done, total) => {
      recordings.set(id, { done, total })
      touch(id, false)
    }
    errors.delete(id)
    if (request) approved.add(request)
    show(0, 0)
    stayAwake()
    // Recording can take minutes, so the phone follows it as a change.
    void (async () => {
      try {
        const made = await desk.recordStoryboard(id, body.key, show)
        recordings.delete(id)
        if (made)
          await send(
            id,
            {
              text: "Make the video from this storyboard.",
              threadId: body.threadId,
              request,
            },
            "build"
          )
        else approved.delete(request)
      } catch (error) {
        approved.delete(request)
        errors.set(id, {
          threadId: body.threadId ?? id,
          message: error.message,
        })
      } finally {
        recordings.delete(id)
        touch(id)
        stayAwake()
      }
    })()
    return { id }
  }

  const gigabytes = (n) => (n / 1024 ** 3).toFixed(1) + " GB"
  async function upload(request, url, device) {
    const size = Number(request.headers["content-length"])
    if (!(size > 0)) throw new Refused(411, "That file is empty.")
    if (size > maxUpload) throw new Refused(413, "That file is too large.")
    const mime = request.headers["content-type"] ?? ""
    const given = basename(url.searchParams.get("name") ?? "")
      .replace(/[\x00-\x1f/\\:]/g, "")
      .slice(-180)
    const token = randomUUID()
    const path = join(uploadFolder, token)
    await fs.mkdir(uploadFolder, { recursive: true, mode: 0o700 })
    await sweepUploads()
    const { bavail, bsize } = await fs.statfs(uploadFolder)
    const free = Math.max(0, bavail * bsize - spare)
    if (size > free)
      throw new Refused(
        507,
        `Your Mac has ${gigabytes(free)} free for this, and the file is ${gigabytes(size)}. Make some space, then add it again.`
      )
    arriving.add(token)
    try {
      await pipeline(
        request,
        createWriteStream(path, { flags: "wx", mode: 0o600 })
      )
      if ((await fs.stat(path)).size !== size)
        throw new Refused(400, "The upload was cut short.")
    } catch (error) {
      await fs.rm(path, { force: true })
      arriving.delete(token)
      throw error
    }
    await remember(token, {
      path,
      owner: device.id,
      name: given && !given.startsWith(".") ? given : "From iPhone",
      mime: /^[\w.+-]+\/[\w.+-]+$/.test(mime)
        ? mime
        : "application/octet-stream",
    })
    arriving.delete(token)
    return { upload: token }
  }

  // Each poster needs a hidden window, so make one at a time.
  let drawing = Promise.resolve()
  async function poster(id) {
    const { video } = await recordOf(id)
    if (!hasCut(video)) throw new Refused(404, "Nothing to show yet.")
    const key = id + video.revision
    if (!posters.has(key)) {
      const made = drawing.then(() => desk.poster(id, video.revision, 540))
      drawing = made.catch(() => {})
      posters.set(key, made)
      made.then(
        (jpeg) => jpeg || posters.delete(key),
        () => posters.delete(key)
      )
      if (posters.size > 200) posters.delete(posters.keys().next().value)
    }
    const jpeg = await posters.get(key).catch(() => null)
    if (!jpeg) throw new Refused(404, "Nothing to show yet.")
    return new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } })
  }

  // One small frame of a clip, so the phone doesn't fetch whole videos.
  let thumbing = Promise.resolve()
  async function thumb(key, media) {
    const all = await library()
    const record = all.records.get(key)
    if (!mediaName.test(media ?? "")) throw new Refused(404, "Not found.")
    const path = record
      ? videoAssets(record.video).some((a) => a.media === media) &&
        join(record.dir, "assets", media)
      : all.poolPath(key, media)
    if (!path || !(await fs.lstat(path).catch(() => null))?.isFile())
      throw new Refused(404, "Not found.")
    const made = thumbing.then(() =>
      promisify(execFile)(
        "ffmpeg",
        [
          ..."-nostdin -loglevel error -protocol_whitelist file,pipe -i".split(
            " "
          ),
          path,
          ..."-vf thumbnail=24,scale=480:-2 -frames:v 1 -f mjpeg pipe:1".split(
            " "
          ),
        ],
        { encoding: "buffer", timeout: 15000, maxBuffer: 4 * 1024 * 1024 }
      )
    )
    thumbing = made.catch(() => {})
    const { stdout } = await made.catch(() => ({}))
    if (!stdout?.length) throw new Refused(404, "Nothing to show yet.")
    return new Response(stdout, { headers: { "Content-Type": "image/jpeg" } })
  }

  async function makeMovie(id) {
    const { video } = await recordOf(id)
    if (!hasCut(video)) throw new Refused(409, "There is no video yet.")
    const job = jobs.get(id)
    // The Mac is making it already. The phone gets that one when it's done.
    if (job?.state.exporting) return { id, state: "following" }
    if (job)
      throw new Refused(409, "This video is busy. Wait for it to finish.")
    outcomes.delete(id)
    await desk.exportTo(id)
    return { id, state: "started" }
  }
  // The phone says which version it wants, and gets that one or none.
  async function movie(id, url, request) {
    await recordOf(id)
    const wanted = url.searchParams.get("key") || undefined
    if (wanted && !/^[a-f0-9]{64}$/.test(wanted))
      throw new Refused(400, "Cast Rapid couldn’t read that.")
    const found = await desk.rendered(id, wanted)
    if (!found)
      throw new Refused(
        wanted ? 409 : 404,
        wanted
          ? "The video has changed since then. Make it again."
          : "Prepare the video first.",
        "version"
      )
    return movieFile(found, request)
  }
  // The small movie of one cut, for playing while editing.
  async function preview(id, url, request) {
    await recordOf(id)
    const key = url.searchParams.get("key") ?? ""
    if (!/^[a-f0-9]{64}$/.test(key))
      throw new Refused(400, "Cast Rapid couldn’t read that.")
    const path = await desk.previews.find(key)
    if (!path) throw new Refused(409, "The video changed. Try again.", "version")
    return movieFile({ key, path }, request)
  }
  async function movieFile(found, request) {
    const reply = await streamMedia(
      found.path,
      new Request("https://mac/", {
        method: request.method,
        headers: request.headers.range
          ? { range: request.headers.range }
          : undefined,
      })
    )
    reply.headers.set("ETag", `"${found.key}"`)
    return reply
  }

  async function pair(body) {
    const given = Buffer.from(digest(String(body.code ?? "")))
    if (
      !pairing ||
      pairing.until < Date.now() ||
      !timingSafeEqual(given, Buffer.from(digest(pairing.code)))
    )
      throw new Refused(
        403,
        "That code has expired. Show a new one in Settings on your Mac."
      )
    pairing = undefined
    const token = randomBytes(32).toString("base64url")
    settings.devices.push({
      id: randomUUID(),
      name:
        String(body.name ?? "")
          .replace(/[\x00-\x1f]/g, "")
          .trim()
          .slice(0, 60) || "iPhone",
      key: digest(token),
      added: Date.now(),
      seen: Date.now(),
    })
    await store()
    update()
    return { token, mac: hostname().replace(/\..*$/, ""), app: build }
  }

  async function json(request) {
    const parts = []
    let size = 0
    for await (const part of request) {
      size += part.length
      if (size > 1024 * 1024) throw new Refused(413, "That is too long.")
      parts.push(part)
    }
    try {
      const body = JSON.parse(Buffer.concat(parts).toString() || "{}")
      if (body && typeof body === "object" && !Array.isArray(body)) return body
    } catch {}
    throw new Refused(400, "Cast Rapid couldn’t read that.")
  }

  const can = actions({
    desk,
    recordOf,
    preferences,
    tell,
    attachments,
    touch,
    uploads,
  })
  async function act(name, body) {
    if (!Object.hasOwn(can, name)) throw new Refused(404, "Not found.")
    await library()
    try {
      return await can[name](body)
    } catch (error) {
      if (error instanceof Refused) throw error
      // A slip in the code says nothing useful to a person.
      if (error.conflict) throw new Refused(409, error.message, "conflict")
      const ours = error.constructor === Error && !error.code
      if (!ours) console.error(error)
      throw new Refused(
        409,
        ours ? error.message : "Your Mac couldn’t do that. Try again."
      )
    }
  }
  // Pictures, sounds, style previews and the live cut: what the window shows.
  async function media(request, path, url) {
    await library()
    const [host, ...rest] = path
    if (!host || !rest.length) throw new Refused(404, "Not found.")
    const { range } = request.headers
    const found = await desk.serve(
      new Request("chop://" + host + "/" + rest.join("/") + url.search, {
        headers: range ? { range } : undefined,
      })
    )
    if (found.status === 404) throw new Refused(404, "Not found.")
    return found
  }

  async function route(request) {
    const url = new URL(request.url, "https://mac")
    const method = request.method === "HEAD" ? "GET" : request.method
    const path = url.pathname.split("/").filter(Boolean)
    const at = method + " " + path[0]
    if (at === "POST pair" && path.length === 1)
      return pair(await json(request))
    const [, token] = /^Bearer ([\w-]{43})$/.exec(
      request.headers.authorization ?? ""
    ) ?? [null, ""]
    const key = digest(token)
    const device = token && settings.devices.find((d) => d.key === key)
    if (!device)
      throw new Refused(
        401,
        "This iPhone is no longer connected to the Mac.",
        "revoked"
      )
    device.seen = Date.now()
    if (at === "GET changes") return changes(url, request)
    if (at === "POST uploads") return upload(request, url, device)
    if (at === "DELETE uploads") {
      await release([path[1] ?? ""])
      return {}
    }
    if (at === "GET thumb") return thumb(path[1], path[2])
    if (at === "GET media") return media(request, path.slice(1), url)
    if (at === "POST call" && path.length === 2)
      return act(path[1], await json(request))
    if (at === "DELETE device") {
      await forget(device.id)
      return {}
    }
    if (path[0] !== "videos") throw new Refused(404, "Not found.")
    const [, id, action] = path
    if (method === "POST" && !id) return create(await json(request))
    if (method === "GET") {
      if (!action)
        return detail(id, url.searchParams.get("thread") || undefined)
      if (action === "poster") return poster(id)
      if (action === "movie") return movie(id, url, request)
      if (action === "preview") return preview(id, url, request)
    }
    if (method === "POST") {
      const body = await json(request)
      if (action === "messages") return send(id, body)
      if (action === "storyboard") return approveStoryboard(id, body)
      if (action === "movie") return makeMovie(id)
      if (action === "stop") {
        await call(recordings.has(id) ? "stopSpeech" : "stop", id)
        return {}
      }
      if (action === "retry") {
        const { video } = await recordOf(id)
        const threadId = body.threadId ?? id
        const thread = threadFor(video, threadId)
        if (!thread)
          throw new Refused(404, "That thread is no longer on the Mac.")
        await ask(id, agentFor(id, thread), threadId)
        return {}
      }
      if (action === "approve") {
        const { requestId, allow } = body
        const answers =
          Array.isArray(allow) && allow.every((a) => typeof a === "string")
        if (
          typeof requestId !== "string" ||
          !(typeof allow === "boolean" || allow === "thread" || answers)
        )
          throw new Refused(400, "Cast Rapid couldn’t read that.")
        // Never answer a newer question than the one on the phone.
        if (jobs.get(id)?.state.requestId !== requestId)
          throw new Refused(409, "That request was already answered.")
        await call("approve", id, requestId, allow)
        return {}
      }
    }
    throw new Refused(404, "Not found.")
  }

  async function answer(request, response) {
    let result
    try {
      result = await route(request)
      if (!(result instanceof Response)) result = Response.json(result)
    } catch (error) {
      if (!(error instanceof Refused)) console.error(error)
      result = Response.json(
        {
          error: error.message || "Something went wrong on the Mac.",
          ...(error instanceof Refused && error.code && { code: error.code }),
        },
        { status: error.status ?? 500 }
      )
      // Don't read the rest of a file that was refused.
      if (!request.complete) response.shouldKeepAlive = false
    }
    if (response.destroyed) return void result.body?.cancel()
    response.writeHead(result.status, {
      "Cache-Control": "no-store",
      ...Object.fromEntries(result.headers),
    })
    if (!result.body || request.method === "HEAD") {
      await result.body?.cancel()
      return response.end()
    }
    await pipeline(Readable.fromWeb(result.body), response).catch(() => {})
  }

  async function certificate() {
    const key = join(folder, "key.pem")
    const cert = join(folder, "certificate.pem")
    const load = async () => ({
      key: await fs.readFile(key),
      cert: await fs.readFile(cert),
    })
    const existing = await load().catch(() => null)
    if (existing) return existing
    await fs.mkdir(folder, { recursive: true, mode: 0o700 })
    await fs.writeFile(key, "", { mode: 0o600 })
    try {
      await promisify(execFile)("/usr/bin/openssl", [
        ..."req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -pkeyopt ec_param_enc:named_curve -nodes -sha256 -days 3650 -subj /CN=Motionsmith".split(
          " "
        ),
        "-keyout",
        key,
        "-out",
        cert,
      ])
      await fs.chmod(key, 0o600)
      return await load()
    } catch (error) {
      await fs.rm(key, { force: true })
      await fs.rm(cert, { force: true })
      throw error
    }
  }

  async function start() {
    if (server) return
    problem = undefined
    try {
      const identity = await certificate()
      fingerprint = createHash("sha256")
        .update(new X509Certificate(identity.cert).raw)
        .digest("hex")
      const next = createServer(
        // Large footage takes longer than the usual five minutes.
        { ...identity, minVersion: "TLSv1.2", requestTimeout: 0 },
        (request, response) => void answer(request, response)
      )
      await new Promise((resolve, reject) => {
        next.once("error", reject)
        next.listen(settings.port, alone ? "127.0.0.1" : undefined, resolve)
      })
      next.on("error", console.error)
      server = next
      settings.port = next.address().port
    } catch (error) {
      problem =
        error.code === "EADDRINUSE"
          ? "Another app is using this connection. Quit it, then turn this on again."
          : "Couldn’t start the iPhone connection. " + error.message
    }
  }
  async function stop() {
    pairing = undefined
    const old = server
    server = undefined
    stayAwake()
    if (!old) return
    old.close()
    old.closeAllConnections()
  }
  async function forget(id) {
    settings.devices = settings.devices.filter((d) => d.id !== id)
    await store()
    await release(
      [...uploads].filter(([, u]) => u.owner === id).map(([token]) => token)
    )
    // Ends what the phone still has open. Others connect again by themselves.
    setTimeout(() => server?.closeAllConnections(), 200)
    update()
  }

  function status() {
    const live = server && pairing && pairing.until > Date.now()
    return {
      enabled: settings.enabled,
      problem: problem ?? "",
      link: live
        ? "motionsmith://pair?" +
          new URLSearchParams({
            code: pairing.code,
            print: fingerprint,
            port: String(settings.port),
            hosts: (alone ? ["127.0.0.1"] : addresses()).join(","),
            name: hostname().replace(/\..*$/, ""),
          })
        : "",
      devices: settings.devices.map(({ id, name, seen }) => ({
        id,
        name,
        seen,
      })),
    }
  }
  // What the Settings window asks for.
  async function change(action, value) {
    if (action === "enabled") {
      settings.enabled = value === "true"
      if (settings.enabled) await start()
      else await stop()
      if (problem) settings.enabled = false
      await store()
      if (settings.enabled && !settings.devices.length) action = "pair"
    }
    if (action === "pair" && server) {
      const code = randomBytes(16).toString("base64url")
      pairing = { code, until: Date.now() + codeLife }
      setTimeout(() => {
        if (pairing?.code !== code) return
        pairing = undefined
        update()
      }, codeLife).unref()
    }
    if (action === "cancel") pairing = undefined
    if (action === "forget") return forget(value)
    update()
  }

  await loadUploads()
  setInterval(() => void sweepUploads().catch(console.error), 3600000).unref()
  // Earlier versions kept a second copy of every finished video here.
  await fs.rm(join(folder, "movies"), { recursive: true, force: true })
  if (settings.enabled) await start()
  app.on("will-quit", () => void stop())
  // The window's own settings and archive are part of what a phone shows.
  return {
    status,
    change,
    touched: (whole) => touch(undefined, whole, "settings"),
  }
}
module.exports = { phone, addresses, workingTitle, bridge }
