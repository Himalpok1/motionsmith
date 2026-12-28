// Counts the tokens that agents use, in a small file on this Mac. It holds
// numbers, model names and the video's title: no messages and no replies. It is
// never sent anywhere.
const fs = require("node:fs")
const { createInterface } = require("node:readline")
const { basename, join, sep } = require("node:path")
const { randomUUID } = require("node:crypto")
const { checked, costOf, plainName, priceOf } = require("./prices.cjs")

const fields = ["input", "cached", "write", "write1h", "output"]
const nothing = () => ({ input: 0, cached: 0, write: 0, write1h: 0, output: 0 })
const whole = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0)
const tokensOf = (row) => fields.reduce((sum, key) => sum + (row[key] || 0), 0)
const mostSessions = 400

// Without a folder nothing is kept, which is what unit tests of other parts
// rely on.
let folder
const files = () => ({
  ledger: join(folder, "usage.jsonl"),
  state: join(folder, "usage-state.json"),
})
function state() {
  try {
    return JSON.parse(fs.readFileSync(files().state, "utf8"))
  } catch {
    return {}
  }
}
function saveState(value) {
  const file = files().state
  fs.writeFileSync(file + ".new", JSON.stringify(value))
  fs.renameSync(file + ".new", file)
}
function configure({ dir }) {
  folder = dir
  if (!dir) return
  try {
    const now = state()
    // Usage from before this moment can only come from the CLIs' own logs.
    if (!now.started) saveState({ ...now, started: Date.now() })
  } catch {}
}
function append(rows) {
  if (!folder || !rows.length) return
  fs.appendFileSync(
    files().ledger,
    rows.map((row) => JSON.stringify(row) + "\n").join("")
  )
}

// Codex and most servers count input that was read again as part of the input.
function fromCodex(u = {}) {
  const cached = whole(u.cachedInputTokens ?? u.cached_input_tokens)
  const write = whole(u.cacheWriteInputTokens ?? u.cache_write_input_tokens)
  const input = whole(u.inputTokens ?? u.input_tokens)
  const output = whole(u.outputTokens ?? u.output_tokens)
  const total = whole(u.totalTokens ?? u.total_tokens)
  return {
    ...nothing(),
    // Something that only reports a total is counted as input.
    input: input || output ? whole(input - cached - write) : total,
    cached,
    write,
    output,
  }
}
function fromClaude(u = {}) {
  const hour = whole(u.cache_creation?.ephemeral_1h_input_tokens)
  return {
    input: whole(u.input_tokens),
    cached: whole(u.cache_read_input_tokens),
    write: whole(whole(u.cache_creation_input_tokens) - hour),
    write1h: hour,
    output: whole(u.output_tokens),
  }
}
function fromServer(u = {}) {
  const cached = whole(u.inputTokenDetails?.cacheReadTokens)
  const write = whole(u.inputTokenDetails?.cacheWriteTokens)
  const input = whole(u.inputTokens)
  const output = whole(u.outputTokens)
  return {
    ...nothing(),
    input:
      input || output ? whole(input - cached - write) : whole(u.totalTokens),
    cached,
    write,
    output,
  }
}

// Counts one run of an agent, with everyone it hands work to.
function createMeter({
  provider,
  purpose = {},
  session,
  light,
  model: chosen,
}) {
  const requests = new Map()
  const threads = new Map()
  let model = provider === "api" ? undefined : chosen || undefined
  let server
  // Claude Code's own totals, which also cover its subagents.
  let totals
  let saved = false

  function request(id, used, by) {
    const old = requests.get(id)
    requests.set(id, {
      model: by ?? old?.model,
      // The same request is reported several times while it is written.
      used: old
        ? Object.fromEntries(
            fields.map((key) => [key, Math.max(old.used[key], used[key])])
          )
        : used,
    })
  }
  function fromRequests() {
    const rows = new Map()
    for (const { model: by, used } of requests.values()) {
      const name = by || model || "unknown"
      const row = rows.get(name) ?? { ...nothing(), usd: 0 }
      for (const key of fields) row[key] += used[key]
      const usd = server?.local ? undefined : costOf(name, used)
      row.usd = usd === undefined ? undefined : row.usd + usd
      rows.set(name, row)
    }
    return rows
  }
  // A conversation that goes on starts with the totals of its earlier turns.
  function fromTotals(before) {
    const rows = new Map()
    for (const [name, now] of Object.entries(totals)) {
      const old = before[name]
      // Smaller than before means that counting started again.
      const base = old && fields.every((k) => now[k] >= old[k]) ? old : {}
      const row = nothing()
      for (const key of fields) row[key] = now[key] - (base[key] || 0)
      if (!tokensOf(row)) continue
      row.usd = Number.isFinite(now.usd)
        ? Math.max(0, now.usd - (base.usd || 0))
        : costOf(name, row)
      rows.set(name, row)
    }
    return rows
  }

  return {
    model(name) {
      if (typeof name === "string" && name) model = name
    },
    server(details) {
      server = details
    },
    request,
    // Codex reports each request with the thread's running total.
    codex(id, { last, total } = {}, { by, replayed } = {}) {
      if (!last) return
      const now = whole(total?.totalTokens ?? total?.total_tokens)
      const before = threads.get(id)
      if (now) threads.set(id, now)
      if (replayed || (now && now === before)) return
      request(id + ":" + requests.size, fromCodex(last), by)
    },
    claude(usage) {
      totals = Object.fromEntries(
        Object.entries(usage).map(([name, u]) => {
          const hour = whole(u.cacheCreationEphemeral1hInputTokens)
          return [
            name,
            {
              input: whole(u.inputTokens),
              cached: whole(u.cacheReadInputTokens),
              write: whole(whole(u.cacheCreationInputTokens) - hour),
              write1h: hour,
              output: whole(u.outputTokens),
              usd: Number.isFinite(u.costUSD) ? u.costUSD : undefined,
            },
          ]
        })
      )
    },
    save(ended) {
      if (saved || !folder) return
      saved = true
      try {
        let rows
        if (provider === "claude") {
          const now = state()
          const sessions = now.sessions ?? {}
          const before = session ? sessions[session] : {}
          rows = totals && before ? fromTotals(before) : fromRequests()
          if (!light && (session || ended)) {
            // After a turn that broke off, the totals can't be told apart, so
            // the next turn is counted request by request.
            delete sessions[session]
            if (totals && ended) sessions[ended] = totals
            saveState({
              ...now,
              sessions: Object.fromEntries(
                Object.entries(sessions).slice(-mostSessions)
              ),
            })
          }
        } else rows = fromRequests()
        const at = Date.now()
        const run = randomUUID().slice(0, 8)
        append(
          [...rows]
            .filter(([, row]) => tokensOf(row))
            .map(([name, row]) => ({
              at,
              run,
              provider,
              model: name,
              kind: purpose.kind ?? "other",
              ...(purpose.video && { video: purpose.video }),
              ...(purpose.title && { title: purpose.title }),
              ...(server && { connection: server.name, local: server.local }),
              ...row,
            }))
        )
      } catch {
        // Counting must never get in the way of the work itself.
      }
    },
  }
}

// ---- Usage from before the app counted it ----

const kinds = [
  [/^Style suggestions request/, "suggestions"],
  [/^Style preview request/, "artwork"],
  [/^Style chat request/, "style"],
  [/^Asset drawing request/, "asset"],
]
const kindOf = (text) =>
  kinds.find(([start]) => start.test(text))?.[1] ?? "video"
const inside = (path, roots) =>
  typeof path === "string" &&
  roots.some((root) => path === root || path.startsWith(root + sep))

async function logs(dir) {
  const entries = await fs.promises
    .readdir(dir, { recursive: true, withFileTypes: true })
    .catch(() => [])
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".jsonl"))
    .map((e) => join(e.parentPath, e.name))
}
async function eachLine(file, wanted, use) {
  const lines = createInterface({
    input: fs.createReadStream(file, "utf8"),
    crlfDelay: Infinity,
  })
  try {
    for await (const line of lines) {
      if (!wanted.test(line)) continue
      let value
      try {
        value = JSON.parse(line)
      } catch {
        continue
      }
      if (use(value) === false) return
    }
  } catch {
    // A log that can't be read is left out.
  } finally {
    lines.close()
  }
}

async function readClaude(home, roots, before, add) {
  const seen = new Set()
  const base = join(home, ".claude", "projects")
  const encoded = roots.map((root) => root.replace(/[^A-Za-z0-9]/g, "-"))
  const folders = await fs.promises.readdir(base).catch(() => [])
  for (const name of folders) {
    if (!encoded.some((root) => name.startsWith(root))) continue
    for (const file of await logs(join(base, name))) {
      let kind = "video",
        asked = false
      const last = new Map()
      await eachLine(file, /"usage"|"type":"user"/, (m) => {
        if (m.entrypoint !== "sdk-cli" || !inside(m.cwd, roots)) return
        if (m.type === "user" && !asked && !m.isSidechain) {
          const content = m.message?.content
          const text =
            typeof content === "string" ? content : content?.[0]?.text
          if (typeof text === "string") {
            kind = kindOf(text)
            asked = true
          }
        }
        const at = Date.parse(m.timestamp)
        const id = m.message?.id
        if (m.type !== "assistant" || !id || !(at < before)) return
        // Later lines of the same message have the final numbers.
        last.set(id, {
          at,
          cwd: m.cwd,
          kind,
          model: m.message.model,
          used: fromClaude(m.message.usage),
        })
      })
      for (const [id, entry] of last) {
        if (seen.has(id) || entry.model === "<synthetic>") continue
        seen.add(id)
        add({ provider: "claude", ...entry })
      }
    }
  }
}
async function readCodex(home, roots, before, add) {
  for (const name of ["sessions", "archived_sessions"])
    for (const file of await logs(join(home, ".codex", name))) {
      let cwd,
        model,
        total,
        kind = "video",
        asked = false
      await eachLine(
        file,
        /"session_meta"|"turn_context"|"token_count"|"user_message"/,
        ({ type, payload: p, timestamp }) => {
          if (type === "session_meta") {
            if (cwd) return
            if (p.originator !== "chop" || !inside(p.cwd, roots)) return false
            cwd = p.cwd
          }
          if (!cwd) return
          if (type === "turn_context") model = p.model ?? model
          if (p?.type === "user_message" && !asked) {
            kind = kindOf(String(p.message ?? ""))
            asked = true
          }
          if (p?.type !== "token_count" || !p.info) return
          const now = p.info.total_token_usage?.total_tokens
          if (now === total) return
          total = now
          const at = Date.parse(timestamp)
          if (at < before)
            add({
              provider: "codex",
              at,
              cwd,
              kind,
              model: model ?? "unknown",
              used: fromCodex(p.info.last_token_usage),
            })
        }
      )
    }
}

// Reads only the numbers of this library's conversations from the logs that
// Claude Code and Codex keep. Each hour becomes one row.
async function readEarlier({ home, roots, before, videoOf = () => undefined }) {
  const rows = new Map()
  const add = ({ provider, at, cwd, kind, model, used }) => {
    if (!tokensOf(used)) return
    const video = videoOf(cwd)
    const name = plainName(model)
    const hour = Math.floor(at / 3600000) * 3600000
    const key = [hour, provider, name, kind, video?.id].join("|")
    const row = rows.get(key) ?? {
      at,
      earlier: true,
      provider,
      model: name,
      kind,
      ...(video && { video: video.id, title: video.title }),
      ...nothing(),
      usd: 0,
    }
    for (const field of fields) row[field] += used[field]
    const usd = costOf(name, used)
    row.usd = usd === undefined ? undefined : row.usd + usd
    rows.set(key, row)
  }
  await readClaude(home, roots, before, add)
  await readCodex(home, roots, before, add)
  return [...rows.values()].sort((a, b) => a.at - b.at)
}
let importing
function importEarlier(options) {
  if (!folder || state().imported) return Promise.resolve()
  importing ??= readEarlier({ ...options, before: state().started })
    .then((rows) => {
      append(rows)
      saveState({ ...state(), imported: Date.now() })
    })
    .catch(() => {})
    .finally(() => (importing = undefined))
  return importing
}

// ---- What the Dashboard shows ----

function read() {
  if (!folder) return []
  let text = ""
  try {
    text = fs.readFileSync(files().ledger, "utf8")
  } catch {}
  return text.split("\n").flatMap((line) => {
    try {
      const row = JSON.parse(line)
      return Number.isFinite(row.at) ? [row] : []
    } catch {
      return []
    }
  })
}
const midnight = (time, days = 0) => {
  const day = new Date(time)
  day.setHours(0, 0, 0, 0)
  // Counting days, not hours, keeps this right when the clocks change.
  day.setDate(day.getDate() + days)
  return day.getTime()
}
const dollars = (row) =>
  row.local
    ? undefined
    : Number.isFinite(row.usd)
      ? row.usd
      : costOf(row.model, { ...nothing(), ...row })

function sum(rows) {
  const total = { ...nothing(), tokens: 0, usd: 0, local: 0, unpriced: 0 }
  for (const row of rows) {
    for (const key of fields) total[key] += row[key] || 0
    const tokens = tokensOf(row)
    total.tokens += tokens
    const usd = dollars(row)
    if (row.local) total.local += tokens
    else if (usd === undefined) total.unpriced += tokens
    else total.usd += usd
  }
  return total
}
function groups(rows, keyOf, describe) {
  const found = new Map()
  for (const row of rows) {
    const key = keyOf(row)
    if (key === undefined) continue
    const list = found.get(key)
    if (list) list.push(row)
    else found.set(key, [row])
  }
  return [...found]
    .map(([id, list]) => ({ id, ...describe(list), ...sum(list) }))
    .sort((a, b) => b.usd - a.usd || b.tokens - a.tokens)
}
function summary(rows, now, days, titleOf) {
  const from = midnight(now, 1 - days)
  const current = rows.filter((r) => r.at >= from && r.at <= now)
  // Compare with the same stretch of time just before, up to the same hour.
  const earlier = midnight(now, 1 - 2 * days)
  const previous = rows.filter(
    (r) => r.at >= earlier && r.at < earlier + (now - from)
  )
  const starts =
    days === 1
      ? Array.from({ length: 24 }, (_, hour) => {
          const time = new Date(from)
          time.setHours(hour)
          return time.getTime()
        })
      : Array.from({ length: days }, (_, i) => midnight(now, 1 - days + i))
  const series = starts.map((at, i) => {
    const part = current.filter(
      (r) => r.at >= at && r.at < (starts[i + 1] ?? Infinity)
    )
    const { usd, tokens } = sum(part)
    return {
      at,
      usd,
      tokens,
      split: ["claude", "codex", "api"].map((provider) => {
        const { usd, tokens } = sum(part.filter((r) => r.provider === provider))
        return { usd, tokens }
      }),
    }
  })
  return {
    days,
    total: sum(current),
    previous: previous.length ? sum(previous) : undefined,
    series,
    models: groups(
      current,
      (r) => [r.provider, r.connection ?? "", plainName(r.model)].join("|"),
      ([row]) => ({
        name: plainName(row.model),
        model: row.model,
        provider: row.provider,
        connection: row.connection,
        onMac: !!row.local,
        priced: !row.local && !!priceOf(row.model),
      })
    ),
    kinds: groups(
      current,
      (r) => r.kind,
      () => ({})
    ),
    videos: groups(
      current,
      (r) => r.video,
      (list) => {
        const title = titleOf(list[0].video)
        return {
          title: title ?? list.at(-1).title ?? "Deleted video",
          exists: title !== undefined,
        }
      }
    ).slice(0, 5),
  }
}
function report({ now = Date.now(), titleOf = () => undefined } = {}) {
  const rows = read()
  return {
    now,
    checked,
    started: folder ? state().started : undefined,
    first: rows.reduce((least, r) => Math.min(least, r.at), Infinity),
    earlier: rows.some((r) => r.earlier),
    ranges: [1, 7, 30, 90].map((days) => summary(rows, now, days, titleOf)),
  }
}

// Which video a folder belongs to, from its path.
const videoFinder = (records) => {
  const byFolder = new Map(
    [...records.values()].map((r) => [basename(r.dir), r.video])
  )
  return (cwd) => {
    for (const name of cwd.split(sep).reverse())
      if (byFolder.has(name)) return byFolder.get(name)
  }
}

module.exports = {
  configure,
  createMeter,
  fromClaude,
  fromServer,
  importEarlier,
  readEarlier,
  report,
  videoFinder,
}
