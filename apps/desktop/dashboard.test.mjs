import assert from "node:assert/strict"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"

const require = createRequire(import.meta.url)
const { costOf, plainName } = require("./prices.cjs")
const usage = require("./usage.cjs")
const { createStorage, filesIn, spaceOf } = require("./storage.cjs")
const { alike, cutOff } = require("./checks.cjs")
const { accept, createHelper, performer } = require("./helper.cjs")
const { styles } = require("./resources.cjs")

const place = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dashboard-"))
  t.after(() => {
    usage.configure({})
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}
const write = (path, data) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(
    path,
    typeof data === "object" && !Buffer.isBuffer(data)
      ? JSON.stringify(data)
      : data
  )
}
const none = { input: 0, cached: 0, write: 0, write1h: 0, output: 0 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)
const rows = (dir) =>
  readFileSync(join(dir, "usage.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse)

test("prices know every spelling and what a long request costs", () => {
  assert.equal(plainName("anthropic/claude-opus-5.6"), "claude-opus-5-6")
  assert.equal(plainName("claude-opus-5-6[1m]"), "claude-opus-5-6")
  assert.equal(plainName("claude-haiku-4-5-20251001"), "claude-haiku-4-5")
  assert.equal(
    plainName("us.anthropic.claude-sonnet-4-5-20250929-v1:0"),
    "claude-sonnet-4-5"
  )
  near(
    costOf("claude-opus-5-6", {
      input: 1e6,
      cached: 1e6,
      write: 1e6,
      write1h: 1e6,
      output: 1e6,
    }),
    4 + 0.2 + 5 + 8 + 20
  )
  near(costOf("claude-haiku-5-5", { ...none, input: 100000 }), 0.01)
  near(
    costOf("claude-haiku-5-5", { ...none, input: 1, cached: 100000 }),
    (0.5 + 5000) / 1e6
  )
  near(costOf("gpt-6.3-astra", { ...none, input: 1000, output: 1000 }), 0.048)
  near(costOf("gpt-6.3-astra", { ...none, input: 300000, output: 1000 }), 4.86)
  assert.equal(costOf("qwen3-coder", { ...none, input: 5 }), undefined)
})

test("a Claude conversation that goes on is not counted twice", (t) => {
  const dir = place(t)
  usage.configure({ dir })
  const total = (input, output, costUSD) => ({
    "claude-opus-5-6": {
      inputTokens: input,
      outputTokens: output,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 30,
      cacheCreationEphemeral1hInputTokens: 10,
      costUSD,
    },
  })
  const purpose = { kind: "video", video: "v1", title: "One" }
  const one = usage.createMeter({ provider: "claude", purpose })
  one.request("m1", { ...none, input: 1, output: 1 }, "claude-opus-5-6")
  one.claude(total(100, 10, 0.5))
  one.save("s1")
  one.save("s1")
  const two = usage.createMeter({ provider: "claude", purpose, session: "s1" })
  two.claude(total(150, 15, 0.7))
  two.save("s1")
  // Stopped before the totals came: each request counts.
  const three = usage.createMeter({
    provider: "claude",
    purpose,
    session: "s1",
  })
  three.request("m3", { ...none, input: 7, output: 1 }, "claude-opus-5-6")
  three.request("m3", { ...none, output: 9 })
  three.save()
  // The totals of the stopped turn are unknown, so this one can't use them.
  const four = usage.createMeter({ provider: "claude", purpose, session: "s1" })
  four.request("m4", { ...none, input: 3, output: 4 }, "claude-opus-5-6")
  four.claude(total(500, 50, 2))
  four.save("s1")
  const all = rows(dir)
  assert.deepEqual(
    all.map((r) => [r.input, r.write, r.write1h, r.output]),
    [
      [100, 20, 10, 10],
      [50, 0, 0, 5],
      [7, 0, 0, 9],
      [3, 0, 0, 4],
    ]
  )
  near(all[1].usd, 0.2)
  assert.equal(all[0].video, "v1")
})

test("Codex counts each request once, with its agents, and not what is replayed", (t) => {
  const dir = place(t)
  usage.configure({ dir })
  const meter = usage.createMeter({ provider: "codex", session: "old" })
  meter.model("gpt-6.3-astra")
  const use = (n, total) => ({
    last: {
      inputTokens: n,
      cachedInputTokens: n / 2,
      outputTokens: 10,
      totalTokens: n + 10,
    },
    total: { totalTokens: total },
  })
  meter.codex("a", use(1000, 5000), { replayed: true })
  meter.codex("a", use(1000, 5000))
  meter.codex("a", use(100, 5110))
  meter.codex("a", use(100, 5110))
  meter.codex("child", use(40, 50), { by: "gpt-6-luna" })
  meter.save("old")
  assert.deepEqual(
    rows(dir).map((r) => [r.model, r.input, r.cached, r.output]),
    [
      ["gpt-6.3-astra", 50, 50, 10],
      ["gpt-6-luna", 20, 20, 10],
    ]
  )
})

test("local models have no price, and time ranges follow the calendar", (t) => {
  const dir = place(t)
  usage.configure({ dir })
  const local = usage.createMeter({
    provider: "api",
    purpose: { kind: "helper" },
  })
  local.model("claude-opus-5-6")
  local.server({ name: "LM Studio", local: true })
  local.request(
    1,
    usage.fromServer({
      inputTokens: 100,
      inputTokenDetails: { cacheReadTokens: 40 },
      outputTokens: 5,
    })
  )
  local.save()
  assert.equal(rows(dir)[0].usd, undefined)
  const now = new Date(2026, 11, 27, 15).getTime()
  const row = (days, hour, more) => ({
    at: new Date(2026, 11, 27 - days, hour).getTime(),
    provider: "claude",
    model: "claude-opus-5-6",
    kind: "video",
    ...none,
    input: 1000,
    usd: 1,
    ...more,
  })
  write(
    join(dir, "usage.jsonl"),
    [
      row(0, 0, { video: "gone", title: "Old name" }),
      row(1, 14),
      row(1, 23),
      row(6, 1),
      row(7, 23),
      row(29, 1),
      row(30, 1),
      row(89, 1),
      row(90, 1),
      row(0, 2, {
        provider: "api",
        connection: "LM Studio",
        local: true,
        usd: 9,
      }),
      row(0, 3, {
        provider: "api",
        connection: "Other",
        model: "mystery",
        usd: undefined,
      }),
    ]
      .map((r) => JSON.stringify(r))
      .join("\n") + "\nbroken line\n"
  )
  const [today, week, month, quarter] = usage.report({
    now,
    titleOf: () => undefined,
  }).ranges
  assert.equal(today.total.usd, 1)
  assert.equal(today.total.tokens, 3000)
  assert.equal(today.total.local, 1000)
  assert.equal(today.total.unpriced, 1000)
  assert.equal(today.previous.usd, 1)
  assert.equal(today.series.length, 24)
  assert.deepEqual(
    today.videos.map((v) => [v.title, v.exists]),
    [["Old name", false]]
  )
  assert.deepEqual(
    [week, month, quarter].map((r) => [r.total.usd, r.series.length]),
    [
      [4, 7],
      [6, 30],
      [8, 90],
    ]
  )
  assert.equal(
    week.series.reduce((n, p) => n + p.usd, 0),
    4
  )
  assert.equal(today.models.find((m) => m.onMac).usd, 0)
})

test("earlier usage comes only from this library's own conversations", async (t) => {
  const home = place(t)
  const root = join(home, "Movies/Lib")
  const video = join(root, "Projects/Unfiled/Videos/abc")
  const before = Date.parse("2026-12-20T00:00:00Z")
  const says = (id, output, more = {}) =>
    JSON.stringify({
      type: "assistant",
      entrypoint: "sdk-cli",
      cwd: video,
      timestamp: "2026-12-19T10:00:00Z",
      message: {
        id,
        model: "claude-opus-5-6",
        usage: { input_tokens: 10, output_tokens: output },
      },
      ...more,
    })
  const folder = join(
    home,
    ".claude/projects",
    video.replace(/[^A-Za-z0-9]/g, "-")
  )
  write(
    join(folder, "one.jsonl"),
    [
      says("m1", 1),
      says("m1", 50),
      "not json",
      says("m2", 5, { entrypoint: "claude-desktop" }),
      says("m3", 5, { timestamp: "2026-12-21T10:00:00Z" }),
      says("m4", 5, { cwd: "/elsewhere" }),
    ].join("\n")
  )
  const count = (total, last) =>
    JSON.stringify({
      timestamp: "2026-12-19T11:00:00Z",
      type: "event_msg",
      payload: {
        type: "token_count",
        info: {
          total_token_usage: { total_tokens: total },
          last_token_usage: {
            input_tokens: last,
            cached_input_tokens: 0,
            output_tokens: 1,
            total_tokens: last + 1,
          },
        },
      },
    })
  const session = (originator) =>
    [
      JSON.stringify({
        type: "session_meta",
        payload: { originator, cwd: video },
      }),
      JSON.stringify({
        type: "turn_context",
        payload: { model: "gpt-6.3-astra" },
      }),
      count(21, 20),
      count(21, 20),
      count(52, 30),
    ].join("\n")
  write(join(home, ".codex/sessions/2026/a.jsonl"), session("chop"))
  write(join(home, ".codex/sessions/2026/b.jsonl"), session("codex_cli"))
  const found = await usage.readEarlier({
    home,
    roots: [root],
    before,
    videoOf: usage.videoFinder(
      new Map([["v", { dir: video, video: { id: "v", title: "T" } }]])
    ),
  })
  assert.deepEqual(
    found.map((r) => [r.provider, r.input, r.output, r.video]),
    [
      ["claude", 10, 50, "v"],
      ["codex", 50, 2, "v"],
    ]
  )
})

function library(t) {
  const profile = place(t)
  const root = join(profile, "Library")
  const id = "11111111-1111-4111-8111-111111111111"
  const dir = join(root, "Projects/Unfiled/Videos", id)
  write(join(dir, "index.html"), '<img src="assets/gone.png">')
  const style = (n, name, detail) => {
    const sid = `${n}2222222-2222-4222-8222-222222222222`
    write(join(root, "Styles", sid, "style.json"), {
      id: sid,
      name,
      assets: [],
      links: [],
      version: "v" + n,
    })
    write(join(root, "Styles", sid, "style.md"), detail)
    return sid
  }
  const cut = style(1, "Cut", "x".repeat(15990) + " then the")
  const good = style(2, "Good", "Warm paper shapes on ink. ".repeat(5))
  write(
    join(root, "Styles/33333333-3333-4333-8333-333333333333/style.json"),
    "{"
  )
  const video = {
    id,
    title: "First",
    project: "",
    time: Date.now(),
    messages: [
      { role: "user", text: "Hi", assets: [] },
      { role: "assistant", text: "Yes", assets: [] },
    ],
  }
  const lib = {
    root,
    records: new Map([[id, { dir, video }]]),
    styleAssets: new Map(),
    pools: new Map(),
    async trashVideo(key, trash) {
      await trash(this.records.get(key).dir)
      this.records.delete(key)
    },
  }
  const trashed = []
  const trash = async (path) => {
    trashed.push(path)
    rmSync(path, { recursive: true })
  }
  let busy = false
  const caches = join(profile, "Media Cache")
  const temp = join(profile, "tmp")
  mkdirSync(temp)
  const storage = createStorage({
    profile,
    temp,
    caches,
    voicesFolder: join(profile, "Voices"),
    getLibrary: () => lib,
    busy: () => busy,
    trash,
  })
  return {
    profile,
    lib,
    id,
    cut,
    good,
    trash,
    trashed,
    storage,
    caches,
    temp,
    setBusy: (v) => (busy = v),
  }
}

test(
  "copies that share space count once",
  { skip: !existsSync(join(import.meta.dirname, "dist/controls.node")) },
  async (t) => {
    const dir = place(t)
    write(join(dir, "a/one"), Buffer.alloc(1e6, 7))
    mkdirSync(join(dir, "b"))
    assert.ok(
      require("./dist/controls.node").cloneMedia(
        join(dir, "a/one"),
        join(dir, "b/two")
      )
    )
    const a = spaceOf(await filesIn(join(dir, "a")))
    const both = spaceOf(await filesIn(dir))
    assert.ok(a.size >= 1e6 && a.frees === 0)
    assert.ok(both.size < 1.1e6 && both.frees === both.size)
  }
)

test("clearing removes only what the app makes again", async (t) => {
  const { lib, id, storage, caches, temp, profile, setBusy, trashed } =
    library(t)
  write(join(caches, "history/a/blob"), Buffer.alloc(50000, 1))
  write(join(caches, "fonts/font"), "keep")
  write(join(profile, "exports/renders/a.mp4"), "movie")
  write(join(profile, "exports/receipt.json"), "{}")
  write(join(profile, "connections.json"), "{}")
  const outside = join(profile, "outside")
  write(join(outside, "precious"), "keep")
  symlinkSync(outside, join(caches, "node-compile-cache"))
  const old = new Date(Date.now() - 2 * 86400000)
  for (const name of [
    "chop-title-AbC123",
    "someone-else",
    "motionsmith-voice-new",
  ])
    write(join(temp, name, "file"), "x")
  for (const name of ["chop-title-AbC123", "someone-else"])
    utimesSync(join(temp, name), old, old)
  const space = await storage.overview()
  assert.equal(space.items.find((i) => i.id === "undo").safety, "safe")
  assert.equal(space.items.find((i) => i.id === "videos").items[0].id, id)
  setBusy(true)
  await assert.rejects(storage.clearAll(), /finished/)
  setBusy(false)
  await assert.rejects(storage.clear("settings"), /can’t be cleared/)
  await assert.rejects(storage.clear("../.."), /can’t be cleared/)
  assert.ok((await storage.clearAll()) > 0)
  assert.deepEqual(
    [
      join(caches, "history"),
      join(profile, "exports/renders"),
      join(temp, "chop-title-AbC123"),
    ].map(existsSync),
    [false, false, false]
  )
  for (const path of [
    join(caches, "fonts/font"),
    join(profile, "exports/receipt.json"),
    join(profile, "connections.json"),
    join(outside, "precious"),
    join(temp, "someone-else"),
    join(temp, "motionsmith-voice-new"),
    lib.records.get(id).dir,
  ])
    assert.ok(existsSync(path), path)
  const [stray] = await storage.strays()
  assert.equal(stray.kind, "style")
  await assert.rejects(storage.trashStray("Styles"), /no longer/)
  await storage.trashStray(stray.id)
  assert.deepEqual(trashed, [stray.path])
})

test("spots cut off and similar instructions", () => {
  assert.ok(cutOff("x".repeat(16000)))
  assert.ok(cutOff("Use this:\n```js\nlet a"))
  assert.ok(!cutOff("Use this:\n```js\nlet a\n```"))
  const words = Array.from({ length: 40 }, (_, i) => "word" + i).join(" ")
  assert.ok(alike(words, words + " more") > 0.9)
  assert.ok(alike(words, words.replaceAll("word", "other")) < 0.1)
})

const agent = { provider: "claude", model: "", effort: "" }
async function helper(t, answer) {
  const base = library(t)
  const requests = []
  const settled = []
  const made = createHelper({
    root: join(base.profile, "helper"),
    getLibrary: () => base.lib,
    storage: base.storage,
    perform: performer({
      getLibrary: () => base.lib,
      enqueue: (fn) => Promise.resolve().then(fn),
      storage: base.storage,
      trash: base.trash,
      checkIdle() {},
      changed() {},
    }),
    notify: (s) => settled.push(s),
    launch(request) {
      requests.push(request)
      return { result: Promise.resolve(answer(base)), stop() {} }
    },
  })
  const done = async () => {
    while (made.busy()) await new Promise((r) => setTimeout(r, 5))
    return made.actions.view()
  }
  return { ...base, ...made.actions, requests, done }
}

test("the free check finds what is broken, and the helper's fix can be undone", async (t) => {
  const h = await helper(t, ({ cut, good, id }) => ({
    text:
      "One style stops early.\n=== FINDINGS ===\n" +
      JSON.stringify({
        findings: [
          {
            key: "cut:" + cut,
            level: "broken",
            about: { type: "style", id: cut },
            title: "Ending is missing",
            detail: "Adds one.",
            action: "change",
            changes: [{ old: " then the", new: " then it settles." }],
          },
          {
            level: "fix",
            about: { type: "style", id: good },
            title: "Vague",
            detail: "Says little.",
            action: "change",
            changes: [{ old: "not there", new: "" }],
          },
          {
            level: "unneeded",
            about: { type: "video", id },
            title: "Unused",
            detail: "Old.",
            action: "trash",
          },
          {
            level: "unneeded",
            about: { type: "storage", id: "settings" },
            title: "Settings",
            detail: "Big.",
            action: "clear",
          },
          {
            level: "unneeded",
            about: { type: "style", id: "../../x" },
            title: "Bad",
            detail: "Bad.",
            action: "trash",
          },
          {
            level: "unneeded",
            about: { type: "builtin", id: "ArtDeco" },
            title: "Delete it",
            detail: "No.",
            action: "trash",
          },
        ],
        replies: ["Next?"],
      }),
  }))
  const looked = await h.look()
  assert.deepEqual(
    looked.findings.map((f) => f.key.split(":")[0]),
    ["missing", "cut", "stray"]
  )
  assert.equal(looked.looked.looks > 30, true)
  assert.equal(h.requests.length, 0)
  await h.check(agent)
  let state = await h.done()
  assert.equal(h.requests[0].mode, "ask")
  assert.equal(h.requests[0].interactive, false)
  assert.equal(h.requests[0].purpose.kind, "helper")
  const own = state.findings.filter((f) => f.helper)
  assert.deepEqual(
    own.map((f) => f.action?.type).sort(),
    ["changeStyle", "openStyle", "trashVideo", undefined].sort()
  )
  // The helper's fix takes the place of the plain finding.
  assert.equal(state.findings.filter((f) => f.about.id === h.cut).length, 1)
  assert.equal(h.lib.records.size, 1)
  const read = async () =>
    (await styles(h.lib.root)).find((s) => s.id === h.cut).detail
  const before = await read()
  state = await h.act(own.find((f) => f.action?.type === "changeStyle").key)
  assert.ok((await read()).endsWith("then it settles."))
  assert.equal(
    state.findings.some((f) => f.about.id === h.cut),
    false
  )
  state = await h.undo(state.done[0].id)
  assert.equal(await read(), before)
  assert.ok(state.findings.some((f) => f.key === "cut:" + h.cut))
  state = await h.dismiss("cut:" + h.cut)
  assert.equal(state.hidden, 1)
  assert.equal(
    state.findings.some((f) => f.key === "cut:" + h.cut),
    false
  )
  state = await h.act(
    state.findings.find((f) => f.action?.type === "trashVideo").key
  )
  assert.equal(h.lib.records.size, 0)
  assert.equal(
    state.findings.some((f) => f.about.type === "video"),
    false
  )
  await assert.rejects(h.act("nothing"), /no longer/)
})

test("a failed or broken reply keeps the question and changes nothing", async (t) => {
  const answers = [{ error: "Offline" }, { text: "Half\n=== FINDINGS ===\n{" }]
  const h = await helper(t, () => answers.shift())
  await h.send(agent, "What is big?")
  let state = await h.done()
  assert.equal(state.problem, "Offline")
  await h.retry(agent)
  state = await h.done()
  assert.match(state.problem, /incomplete/)
  assert.deepEqual(
    state.messages.map((m) => m.text),
    ["What is big?", "Half"]
  )
  await assert.rejects(
    h.send({ provider: "rm", model: "", effort: "" }, "Hi"),
    /agent/
  )
  assert.deepEqual(
    accept(
      { findings: "no" },
      {
        report: {
          styles: [],
          space: { items: [] },
          tools: { looks: [], formats: [], shots: [], effects: [] },
        },
      }
    ),
    []
  )
})
