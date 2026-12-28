import test from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { existsSync, promises as fs } from "node:fs"
import { createHash } from "node:crypto"
import { dirname, join } from "node:path"
import { tmpdir } from "node:os"
import connectionsModule from "./connections.cjs"
import providers from "./providers.cjs"
import environment from "./cli-env.cjs"
import looksModule from "./looks.cjs"
import effectsModule from "./effects.cjs"
import shotsModule from "./shots.cjs"
import storyboards from "./storyboard.cjs"
import voice from "./voice.cjs"
import kokoro from "./kokoro.cjs"

const { createConnections, normalizeURL, isLocal } = connectionsModule
const vault = {
  encrypt: async (text) => Buffer.from(text).toString("base64url"),
  decrypt: async (text) => Buffer.from(text, "base64url").toString(),
}
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

// An OpenAI compatible server. Each turn is text, tool calls or a function.
async function server(t, turns = []) {
  const requests = []
  const http = createServer(async (req, res) => {
    let body = ""
    for await (const chunk of req) body += chunk
    const request = {
      url: req.url,
      headers: req.headers,
      body: body && JSON.parse(body),
    }
    requests.push(request)
    if (req.url === "/v1/models") {
      res.setHeader("content-type", "application/json")
      return res.end(JSON.stringify({ data: [{ id: "org/model:q4" }] }))
    }
    if (req.url !== "/v1/chat/completions") return res.writeHead(404).end()
    let turn = turns.shift()
    if (typeof turn === "function") turn = await turn(request, res)
    if (turn === undefined) return
    res.writeHead(200, { "content-type": "text/event-stream" })
    const send = (delta, finish = null) =>
      res.write(
        "data: " +
          JSON.stringify({
            id: "1",
            created: 1,
            model: "m",
            choices: [{ index: 0, delta, finish_reason: finish }],
          }) +
          "\n\n"
      )
    if (typeof turn === "string") send({ role: "assistant", content: turn })
    else
      turn.forEach(([name, input], index) =>
        send({
          tool_calls: [
            {
              index,
              id: "call-" + requests.length + "-" + index,
              type: "function",
              function: {
                name,
                arguments:
                  typeof input === "string" ? input : JSON.stringify(input),
              },
            },
          ],
        })
      )
    send({}, typeof turn === "string" ? "stop" : "tool_calls")
    res.end("data: [DONE]\n\n")
  })
  await new Promise((done) => http.listen(0, "127.0.0.1", done))
  t.after(() => {
    http.closeAllConnections()
    http.close()
  })
  return {
    requests,
    chats: () => requests.filter((r) => r.url.endsWith("/completions")),
    url: "http://127.0.0.1:" + http.address().port + "/v1",
  }
}
async function folder(t) {
  const root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), "chop-api-")))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const cwd = join(root, "video")
  await fs.mkdir(join(cwd, "assets"), { recursive: true })
  await fs.writeFile(join(cwd, "index.html"), "<h1>Before</h1>")
  await fs.writeFile(join(cwd, "video.json"), "{}")
  await fs.writeFile(join(cwd, "assets/clip.txt"), "original")
  await fs.writeFile(join(root, "private.txt"), "secret")
  return { root, cwd }
}
async function run(t, turns, options = {}) {
  const { root, cwd } = options.at ?? (await folder(t))
  const mock = await server(t, turns)
  const updates = []
  const job = providers.launch({
    provider: "api",
    model: "00000000/m",
    connection: {
      connection: {
        name: "Mock",
        format: "openai",
        auth: "bearer",
        // Not a private address as far as the app knows, but it ends up here.
        baseURL: options.elsewhere
          ? mock.url.replace("127.0.0.1", "0.0.0.0")
          : mock.url,
      },
      secrets: { key: "test-key", headers: {} },
      model: { id: "m", ...options.details },
    },
    mode: "auto",
    cwd,
    media: new Map(),
    prompt: "Do it",
    update: (patch) => {
      updates.push(patch)
      if (patch.approval) options.approve?.(patch, job)
    },
    ...options.launch,
  })
  options.started?.(job, mock)
  return { result: await job.result, mock, updates, root, cwd, job }
}
// What the model was told after its tool calls.
const toolResults = (mock) =>
  mock
    .chats()
    .at(-1)
    .body.messages.filter((m) => m.role === "tool")
    .map((m) => m.content)

test("addresses accept what people paste and know what is local", () => {
  for (const [typed, expected] of [
    ["localhost:11434", "http://localhost:11434/v1"],
    ["192.168.1.20:8000/v1/", "http://192.168.1.20:8000/v1"],
    ["api.example.com", "https://api.example.com/v1"],
    [
      "https://api.example.com/v1/chat/completions",
      "https://api.example.com/v1",
    ],
    [
      "https://api.example.com/v1beta/openai",
      "https://api.example.com/v1beta/openai",
    ],
  ])
    assert.equal(normalizeURL(typed), expected)
  assert.throws(() => normalizeURL("https://user:pass@example.com"))
  assert.throws(() => normalizeURL("file:///etc/passwd"))
  assert.equal(isLocal("http://127.0.0.1:1/v1"), true)
  assert.equal(isLocal("https://127.0.0.1.example.com/v1"), false)
})

test("keys are sealed, never listed, and stay with their own server", async (t) => {
  const { root } = await folder(t)
  const first = await server(t)
  const second = await server(t)
  const store = createConnections({ dir: root, vault })
  const input = {
    name: "Mine",
    baseURL: first.url,
    key: "sk-private",
    headers: { "x-team": "blue-secret" },
  }
  const models = await store.models(input)
  assert.equal(models[0].id, "org/model:q4")
  assert.equal(first.requests.at(-1).headers.authorization, "Bearer sk-private")
  const saved = await store.save({ ...input, models })
  const file = await fs.readFile(join(root, "connections.json"), "utf8")
  assert.doesNotMatch(file, /sk-private|blue-secret/)
  assert.equal(
    (await fs.stat(join(root, "connections.json"))).mode & 0o777,
    0o600
  )
  const listed = JSON.stringify(await store.list())
  assert.doesNotMatch(listed, /sk-private|blue-secret|sealed/)
  assert.match(listed, /"hasKey":true/)
  // A blank key keeps the saved one for the same server only.
  await store.models({ id: saved.id, baseURL: first.url })
  assert.equal(first.requests.at(-1).headers.authorization, "Bearer sk-private")
  await store.models({ id: saved.id, baseURL: second.url })
  assert.equal(second.requests.at(-1).headers.authorization, undefined)
  assert.equal(second.requests.at(-1).headers["x-team"], undefined)
  const resolved = await store.resolve(saved.id + "/org/model:q4")
  assert.equal(resolved.secrets.key, "sk-private")
  await assert.rejects(store.resolve(""), /Choose a model/)
  await store.remove(saved.id)
  await assert.rejects(store.resolve(saved.id + "/x"), /removed/)
  await assert.rejects(
    store.save({ baseURL: "http://example.com", key: "k", models }),
    /unencrypted/
  )
})

test("a redirect never carries the key to another server", async (t) => {
  const { root } = await folder(t)
  const target = await server(t)
  const http = createServer((_, res) =>
    res.writeHead(307, { location: target.url + "/models" }).end()
  )
  await new Promise((done) => http.listen(0, "127.0.0.1", done))
  t.after(() => http.close())
  const store = createConnections({ dir: root, vault })
  await assert.rejects(
    store.models({
      baseURL: "http://127.0.0.1:" + http.address().port,
      key: "sk-private",
    })
  )
  assert.equal(target.requests.length, 0)
})

test("the agent edits the cut and replies with its last message", async (t) => {
  const { result, mock, cwd, updates } = await run(t, [
    [["read_file", { path: "index.html" }]],
    [
      [
        "edit_file",
        { path: "index.html", old_text: "Before", new_text: "After" },
      ],
      ["write_file", { path: "edit/plan.md", content: "Plan" }],
    ],
    "Changed the title.",
  ])
  assert.deepEqual(result, { text: "Changed the title." })
  assert.equal(
    await fs.readFile(join(cwd, "index.html"), "utf8"),
    "<h1>After</h1>"
  )
  assert.equal(await fs.readFile(join(cwd, "edit/plan.md"), "utf8"), "Plan")
  assert.match(toolResults(mock)[0], /Before/)
  assert.equal(mock.requests[0].headers.authorization, "Bearer test-key")
  assert.doesNotMatch(JSON.stringify(updates), /test-key/)
})

test("files outside the video and app data can't be reached or changed", async (t) => {
  const at = await folder(t)
  await fs.symlink(at.root, join(at.cwd, "escape"))
  await fs.symlink(join(at.root, "missing/new.txt"), join(at.cwd, "dangling"))
  const attempts = [
    ["read_file", { path: "../private.txt" }],
    ["read_file", { path: join(at.root, "private.txt") }],
    ["read_file", { path: "escape/private.txt" }],
    ["search_files", { path: "escape", query: "secret" }],
    ["write_file", { path: "../new.txt", content: "x" }],
    ["write_file", { path: "escape/new.txt", content: "x" }],
    ["write_file", { path: "dangling", content: "x" }],
    ["write_file", { path: "video.json", content: "x" }],
    ["write_file", { path: "VIDEO.json", content: "x" }],
    ["write_file", { path: "assets/clip.txt", content: "x" }],
    ["copy_file", { from: "index.html", to: "Versions/1/index.html" }],
    ["copy_file", { from: "../private.txt", to: "edit/private.txt" }],
  ]
  // Even with full access, the file tools keep to the project.
  const { mock } = await run(t, [attempts, "Done"], {
    at,
    launch: { mode: "full" },
  })
  const results = toolResults(mock)
  assert.equal(results.length, attempts.length)
  results.forEach((text, i) => {
    assert.match(text, /^Error: /, attempts[i][0] + " " + attempts[i][1].path)
    assert.doesNotMatch(text, /secret/)
  })
  assert.deepEqual((await fs.readdir(at.root)).sort(), ["private.txt", "video"])
  assert.equal(
    await fs.readFile(join(at.cwd, "assets/clip.txt"), "utf8"),
    "original"
  )
})

test("commands ask first and a thread grant covers only that program", async (t) => {
  const asked = []
  const { mock } = await run(
    t,
    [
      [["run_command", { program: "ffprobe", arguments: ["-version"] }]],
      [["run_command", { program: "ffprobe", arguments: ["-version"] }]],
      [["run_command", { program: "/tmp/ffprobe", arguments: [] }]],
      [["run_command", { program: "sh", arguments: ["-c", "echo hi"] }]],
      "Done",
    ],
    {
      approve({ approval, requestId, rules }, job) {
        asked.push([approval, rules])
        job.answer(requestId, asked.length === 1 ? "thread" : false)
      },
    }
  )
  assert.deepEqual(asked, [
    ["Run command\nffprobe -version", ["api:ffprobe"]],
    ["Run command\n/tmp/ffprobe", undefined],
    ['Run command\nsh -c "echo hi"', undefined],
  ])
  const results = toolResults(mock)
  assert.match(results[0], /ffprobe version/)
  assert.match(results[1], /ffprobe version/)
  assert.match(results[2], /declined/)
  assert.match(results[3], /declined/)
})

test("a model reads the words, pauses and filler of a clip", async (t) => {
  const at = await folder(t)
  await fs.mkdir(join(at.cwd, "Transcripts"), { recursive: true })
  await fs.writeFile(
    join(at.cwd, "Transcripts/clip.txt.json"),
    JSON.stringify([
      { text: "Hello.", start: 0, end: 0.4 },
      { text: "Um,", start: 1.4, end: 1.7 },
      { text: "welcome.", start: 1.8, end: 2.3 },
    ])
  )
  const { mock } = await run(
    t,
    [
      [["read_speech", { clip: "assets/clip.txt" }]],
      [["read_speech", { clip: "../../secret.mp4" }]],
      "Done",
    ],
    { at }
  )
  const results = toolResults(mock)
  assert.match(results[0], /0\.40–1\.40 \(1\.0s\) after “Hello\.”/)
  assert.match(results[0], /1\.40–1\.70 “Um,”/)
  assert.match(results[1], /Can’t find/)
})

test("a model sees how a look moves without asking", async (t) => {
  const { mock } = await run(
    t,
    [
      [["show_look", { name: "Blueprint" }]],
      [["show_look", { name: "Nope" }]],
      "Done",
    ],
    { mode: "ask" }
  )
  const results = toolResults(mock)
  assert.match(results[0], /1\. Every line draws itself/)
  assert.match(results[0], /createDrawable/)
  assert.match(results[1], /no look called Nope/)
})

test("a website is opened only after a yes, whatever the mode", async (t) => {
  const asked = []
  const { mock, cwd } = await run(
    t,
    [
      [["capture_site", { url: "https://example.com/?q=notes" }]],
      [["find_beats", { song: "assets/clip.txt" }]],
      "Done",
    ],
    {
      approve({ approval, requestId, rules }, job) {
        asked.push([approval, rules])
        job.answer(requestId, false)
      },
    }
  )
  // The whole address is shown, because an address can carry words away.
  assert.deepEqual(asked, [
    ["Open website\nhttps://example.com/?q=notes", undefined],
  ])
  const results = toolResults(mock)
  assert.match(results[0], /declined/)
  assert.match(results[1], /has no sound/)
  await assert.rejects(fs.access(join(cwd, "edit/site")))
})

test(
  "an allowed command still can't write outside the video",
  { skip: process.platform !== "darwin" },
  async (t) => {
    process.env.TEST_API_KEY = "sk-in-environment"
    t.after(() => delete process.env.TEST_API_KEY)
    const outside = join(
      process.env.HOME,
      ".motionsmith-sandbox-test-" + process.pid
    )
    t.after(() => fs.rm(outside, { force: true }))
    const { mock, cwd } = await run(
      t,
      [
        [
          ["run_command", { program: "touch", arguments: [outside] }],
          ["run_command", { program: "touch", arguments: ["video.json"] }],
          ["run_command", { program: "rm", arguments: ["assets/clip.txt"] }],
          ["run_command", { program: "touch", arguments: ["made.txt"] }],
          ["run_command", { program: "env", arguments: [] }],
        ],
        "Done",
      ],
      { approve: ({ requestId }, job) => job.answer(requestId, true) }
    )
    const results = toolResults(mock)
    for (const text of results.slice(0, 3)) assert.match(text, /not permitted/i)
    await assert.rejects(fs.access(outside))
    await fs.access(join(cwd, "assets/clip.txt"))
    await fs.access(join(cwd, "made.txt"))
    assert.doesNotMatch(results[4], /sk-in-environment/)
  }
)

test("ask mode covers file changes and quiet mode declines commands", async (t) => {
  const asked = []
  const first = await run(
    t,
    [[["write_file", { path: "edit/a.txt", content: "a" }]], "Done"],
    {
      launch: { mode: "ask" },
      approve: ({ approval, requestId }, job) => {
        asked.push(approval)
        job.answer(requestId, false)
      },
    }
  )
  assert.deepEqual(asked, ["Write file\nedit/a.txt"])
  await assert.rejects(fs.access(join(first.cwd, "edit/a.txt")))
  const quiet = await run(
    t,
    [[["run_command", { program: "ffprobe", arguments: [] }]], "Done"],
    { launch: { mode: "quiet" }, approve: () => assert.fail("Asked") }
  )
  assert.match(toolResults(quiet.mock)[0], /declined/)
})

test("images reach the model as a user message, and only if it can see", async (t) => {
  const at = await folder(t)
  await fs.writeFile(join(at.cwd, "frame.png"), pixel)
  const look = [["read_file", { path: "frame.png" }]]
  const { mock } = await run(t, [look, "Seen"], { at })
  const last = mock.chats().at(-1).body.messages.at(-1)
  assert.equal(last.role, "user")
  assert.match(
    last.content.find((part) => part.type === "image_url").image_url.url,
    /^data:image\/png;base64,/
  )
  const blind = await run(t, [look, "Done"], {
    at,
    details: { vision: false },
  })
  assert.match(toolResults(blind.mock)[0], /can’t view images/)
})

test("a silent model is asked to go on, and never reported as done", async (t) => {
  const start = [["list_files", { path: "." }]]
  const { mock, result } = await run(t, [start, "", "All done"])
  assert.equal(result.text, "All done")
  const history = mock.chats().at(-1).body.messages
  assert.match(JSON.stringify(history.at(-1)), /last message was empty/)
  assert.notEqual(history.at(-2).role, "assistant")
  const gone = await run(t, [start, "", "", ""])
  assert.match(gone.result.text, /stopped without saying/)
})

test("frame times can be left out to see the whole video", async (t) => {
  const { mock } = await run(
    t,
    [
      [
        ["look_at_frames", { video: "." }],
        ["look_at_frames", { video: ".", times: null }],
        ["look_at_frames", { video: ".", times: [] }],
      ],
      "Done",
    ],
    { details: { vision: false } }
  )
  // Reaching the vision check means the arguments were accepted.
  for (const result of toolResults(mock))
    assert.match(result, /can’t view images/)
  assert.equal(toolResults(mock).length, 3)
})

test("mistakes are explained to the model, and repeating one stops the turn", async (t) => {
  const { mock } = await run(t, [
    [
      ["made_up", {}],
      ["read_file", {}],
      ["look_at_frames", { video: ".", times: "1" }],
      ["read_file", "{not json"],
    ],
    "Done",
  ])
  const results = toolResults(mock)
  assert.equal(results.length, 4)
  assert.match(results[0], /no tool called made_up/)
  assert.match(results[1], /Missing argument: path/)
  assert.match(results[2], /times must be of type array/)
  assert.match(results[3], /^Error/)
  const stuck = Array.from({ length: 12 }, () => [
    ["read_file", { path: "gone.txt" }],
  ])
  const { result } = await run(t, stuck)
  assert.match(result.error, /kept repeating/)
})

test("a message sent mid-turn is read before the next step", async (t) => {
  let steered
  const { mock, result } = await run(
    t,
    [
      async () => {
        steered = job.steer("Make it blue")
        return [["list_files", { path: "." }]]
      },
      "Blue it is",
    ],
    { started: (value) => (job = value) }
  )
  var job
  assert.deepEqual(result, { text: "Blue it is" })
  assert.ok(await steered)
  const messages = mock.chats().at(-1).body.messages
  assert.deepEqual(messages.at(-1), { role: "user", content: "Make it blue" })
})

// Stands in for parts.cjs. A part passes once its index.html says "built".
function stubParts(count = 3, options = {}) {
  const calls = []
  return {
    calls,
    async split(dir, { shortest } = {}) {
      calls.push(["split", dir, shortest])
      const parts = []
      for (let n = 1; n <= count; n++) {
        const part = join(dir, "edit/parts", String(n))
        await fs.mkdir(part, { recursive: true })
        await fs.writeFile(join(part, "index.html"), "empty")
        parts.push({
          n,
          label: `Scenes ${n * 2 - 1}–${n * 2}`,
          dir: part,
          from: (n - 1) * 10,
          to: n * 10,
          scenes: ["s" + (n * 2 - 1), "s" + n * 2],
          task: `TASK-${n}. Build your scenes.`,
          ...options.part?.(n),
        })
      }
      return { parts, text: count ? "Split." : "Build this one yourself." }
    },
    async done(dir) {
      calls.push(["done", dir])
      const cut = await fs.readFile(join(dir, "index.html"), "utf8")
      return cut === "built"
        ? { ok: true, problems: [], text: "Joined." }
        : { ok: false, problems: ["Scene s1 is empty."], text: "" }
    },
    async join(dir) {
      calls.push(["join", dir])
      return options.join ?? { ok: true, missing: [], problems: [], text: "" }
    },
  }
}
// Answers each agent by who it is, not by the order the requests arrive in.
const crew = (lead, worker) => {
  const steps = new Map()
  return {
    shift: () => (request, res) => {
      const { messages, tools } = request.body
      const names = tools.map((entry) => entry.function.name)
      const n = names.includes("finish_part")
        ? Number(
            messages
              .find((m) => m.role === "user")
              .content.match(/(?:TASK-|, part )(\d)/)[1]
          )
        : 0
      const step = steps.get(n) ?? 0
      steps.set(n, step + 1)
      return n ? worker({ n, step, messages, names, request, res }) : lead[step]
    },
  }
}
const build = [["build_parts", {}]]
const write = [["write_file", { path: "index.html", content: "built" }]]
const hand = [["finish_part", {}]]
const later = (time) => new Promise((done) => setTimeout(done, time))
const busy = (res, status = 429, after = "0.02") => {
  res.writeHead(status, {
    "content-type": "application/json",
    "retry-after": after,
  })
  res.end('{"error":{"message":"Slow down"}}')
}
const lastWorkers = (updates) =>
  updates.findLast((patch) => patch.workers).workers

test("parts are built side by side and nothing a worker says gets out", async (t) => {
  let active = 0,
    most = 0
  const parts = stubParts(4)
  const seen = []
  const { result, updates, mock, cwd } = await run(
    t,
    crew([build, "All done"], async ({ step, names, messages }) => {
      seen.push({ names, messages })
      most = Math.max(most, ++active)
      await later(20)
      active--
      return step ? hand : write
    }),
    { launch: { parts }, details: { contextLength: 1000 } }
  )
  assert.deepEqual(result, { text: "All done" })
  // A server on this Mac or network gets two at once.
  assert.equal(most, 2)
  for (const n of [1, 2, 3, 4])
    assert.equal(
      await fs.readFile(
        join(cwd, "edit/parts", String(n), "index.html"),
        "utf8"
      ),
      "built"
    )
  assert.equal(
    await fs.readFile(join(cwd, "index.html"), "utf8"),
    "<h1>Before</h1>"
  )
  assert.equal(parts.calls.filter(([name]) => name === "done").length, 4)
  assert.deepEqual(parts.calls.at(-1), ["join", cwd])
  for (const { names } of seen) {
    assert.ok(names.includes("review_video"))
    assert.ok(!names.includes("build_parts"))
    assert.ok(!names.includes("make_voiceover"))
  }
  const lead = mock.chats()[0].body
  const leadTools = lead.tools.map((entry) => entry.function.name)
  assert.ok(leadTools.includes("build_parts"))
  assert.ok(!leadTools.includes("finish_part"))
  assert.match(lead.messages[0].content, /call build_parts once/)
  assert.doesNotMatch(seen[0].messages[0].content, /call build_parts once/)
  assert.deepEqual(
    lastWorkers(updates).map(({ label, status }) => [label, status]),
    [1, 2, 3, 4].map((n) => [`Scenes ${n * 2 - 1}–${n * 2}`, "completed"])
  )
  assert.ok(
    updates.some((patch) =>
      patch.workers?.some((w) => w.activity === "Updating the composition")
    )
  )
  // The lead's own log holds only its one step.
  const steps = updates.findLast((patch) => patch.steps).steps
  assert.equal(steps.length, 1)
  const [report] = toolResults(mock)
  assert.match(report, /Scenes 1–2 \(edit\/parts\/1\): done/)
  assert.match(report, /Review the whole video/)
})

test("a worker's words and reasoning stay out of the reply", async (t) => {
  const { result, updates } = await run(
    t,
    crew([build, "All done"], ({ step }) =>
      step ? (step === 1 ? write : hand) : "SECRET thoughts"
    ),
    { launch: { parts: stubParts(2) } }
  )
  assert.deepEqual(result, { text: "All done" })
  assert.ok(!JSON.stringify(updates).includes("SECRET"))
})

test("a server elsewhere gets three workers at once", async (t) => {
  let active = 0,
    most = 0
  const { cwd, root } = await folder(t)
  const mock = await server(
    t,
    crew([build, "Done"], async ({ step }) => {
      most = Math.max(most, ++active)
      await later(20)
      active--
      return step ? hand : write
    })
  )
  const job = providers.launch({
    provider: "api",
    connection: {
      // Not a private address as far as the app knows, but it ends up here.
      connection: {
        format: "openai",
        auth: "none",
        baseURL: mock.url.replace("127.0.0.1", "0.0.0.0"),
      },
      secrets: { headers: {} },
      model: { id: "m" },
    },
    mode: "auto",
    cwd,
    prompt: "Do it",
    update() {},
    parts: stubParts(4),
  })
  assert.deepEqual(await job.result, { text: "Done" })
  assert.equal(most, 3)
  assert.ok(root)
})

test("a small video is left to the one agent", async (t) => {
  const { mock, updates } = await run(t, [build, "Done"], {
    launch: { parts: stubParts(0) },
  })
  assert.deepEqual(toolResults(mock), ["Build this one yourself."])
  assert.ok(!updates.some((patch) => patch.workers))
})

test("an unfinished part is reminded, tried once more, then reported", async (t) => {
  const asked = []
  const { result, mock, updates } = await run(
    t,
    crew([build, "Done"], ({ n, step, messages }) => {
      if (n === 1) return step ? hand : write
      asked.push(messages)
      // Part 2 recovers in its second attempt. Part 3 never does.
      if (n === 2) return [hand, "I think so", "Yes", write, hand][step]
      return "Finished!"
    }),
    { launch: { parts: stubParts(3) } }
  )
  assert.deepEqual(result, { text: "Done" })
  const second = asked.filter((m) => m[1].content.startsWith("TASK-2"))
  assert.match(second[1].at(-1).content, /Fix this:\nScene s1 is empty/)
  assert.match(second[2].at(-1).content, /call finish_part/)
  // The second attempt starts with a clean history and the problems.
  assert.equal(second[3].length, 2)
  assert.match(second[3][1].content, /What went wrong: Scene s1 is empty/)
  assert.equal(asked.filter((m) => m[1].content.startsWith("TASK-3")).length, 4)
  assert.deepEqual(
    lastWorkers(updates).map((w) => w.status),
    ["completed", "completed", "failed"]
  )
  const [report] = toolResults(mock)
  assert.match(report, /Scenes 3–4 .*: done/)
  assert.match(report, /Scenes 5–6 .*: failed\. It stopped before/)
  assert.match(
    report,
    /Build Scenes 5–6 yourself in index\.html, from 20s to 30s/
  )
})

test("each worker has its own number of steps", async (t) => {
  const { updates } = await run(
    t,
    crew([build, "Done"], ({ step }) =>
      step < 70 ? [["list_files", { path: "." }]] : step < 71 ? write : hand
    ),
    { launch: { parts: stubParts(2) } }
  )
  assert.deepEqual(
    lastWorkers(updates).map((w) => w.status),
    ["completed", "completed"]
  )
})

test("stop ends every worker at once and shows them as stopped", async (t) => {
  const parts = stubParts(3)
  const { result, updates, mock } = await run(
    t,
    crew([build], () => undefined),
    {
      launch: { parts },
      started: (job, mock) => {
        const timer = setInterval(() => {
          if (mock.chats().length < 3) return
          clearInterval(timer)
          job.stop()
        }, 5)
      },
    }
  )
  assert.deepEqual(result, { error: "Stopped" })
  const count = updates.length
  await later(60)
  // Nothing brings a stopped worker back.
  assert.ok(!updates.slice(count).some((patch) => patch.workers))
  assert.equal(mock.chats().length, 3)
  assert.deepEqual(
    lastWorkers(updates).map((w) => w.status),
    ["stopped", "stopped", "stopped"]
  )
  assert.deepEqual(
    parts.calls.map(([name]) => name),
    ["split"]
  )
  // A server on this Mac divides only longer videos.
  assert.equal(parts.calls[0][2], 90)
})

test("workers queue for permission and share what the thread allows", async (t) => {
  const command = [
    ["run_command", { program: "ffprobe", arguments: ["-version"] }],
  ]
  const asked = []
  const { result, updates } = await run(
    t,
    crew([build, "Done"], ({ step }) => [command, write, command, hand][step]),
    {
      launch: { parts: stubParts(2) },
      approve: (patch, job) => {
        asked.push(patch)
        // Let the other worker ask too, then allow it for both.
        if (asked.length === 1)
          setTimeout(
            () =>
              assert.deepEqual(job.answer(patch.requestId, "thread"), [
                "api:ffprobe",
              ]),
            150
          )
      },
    }
  )
  assert.deepEqual(result, { text: "Done" })
  assert.deepEqual(
    [...new Set(asked.map((patch) => patch.requestId))].length,
    1
  )
  assert.match(
    asked[0].approval,
    /^Run command \(Scenes [13]–[24]\)\nffprobe -version/
  )
  assert.deepEqual(
    lastWorkers(updates).map((w) => w.status),
    ["completed", "completed"]
  )
})

test("a worker writes only in its own part and reads the whole video", async (t) => {
  const told = []
  const { cwd, updates } = await run(
    t,
    crew([build, "Done"], ({ n, step, messages }) => {
      if (n === 2) return step ? hand : write
      if (step === 1) told.push(...messages.filter((m) => m.role === "tool"))
      return step
        ? step === 1
          ? write
          : hand
        : [
            ["write_file", { path: "../../../index.html", content: "x" }],
            ["write_file", { path: "../2/index.html", content: "x" }],
            ["read_file", { path: "../../../index.html" }],
            ["read_file", { path: "../../../../private.txt" }],
            ["make_voiceover", {}],
          ]
    }),
    { launch: { parts: stubParts(2) } }
  )
  assert.match(told[0].content, /only write inside/)
  assert.match(told[1].content, /only write inside/)
  assert.match(told[2].content, /Before/)
  assert.match(told[3].content, /outside this project/)
  assert.match(told[4].content, /no tool called make_voiceover/)
  assert.equal(
    await fs.readFile(join(cwd, "index.html"), "utf8"),
    "<h1>Before</h1>"
  )
  assert.equal(lastWorkers(updates)[1].status, "completed")
})

test("a busy server gets fewer workers at once, and no part is lost", async (t) => {
  let active = 0,
    turnedAway = 0,
    after = 0
  const { result, updates } = await run(
    t,
    crew([build, "Done"], async ({ messages, res }) => {
      // Room for one. Once a worker has been turned away, two never overlap.
      if (active) {
        turnedAway++
        return busy(res, turnedAway % 2 ? 429 : 503)
      }
      active++
      await later(15)
      active--
      if (turnedAway) after++
      return messages.some((m) => m.role === "tool") ? hand : write
    }),
    { launch: { parts: stubParts(3) } }
  )
  assert.deepEqual(result, { text: "Done" })
  assert.equal(turnedAway, 1)
  assert.ok(after >= 5)
  assert.ok(
    updates.some((patch) =>
      patch.workers?.some((w) => w.activity === "Waiting for the server")
    )
  )
  assert.deepEqual(
    lastWorkers(updates).map((w) => w.status),
    ["completed", "completed", "completed"]
  )
})

test("a server that stays busy fails the part with the reason", async (t) => {
  const { result, mock } = await run(
    t,
    crew([build, "Done"], ({ n, step, res }) =>
      n === 1 ? busy(res) : step ? hand : write
    ),
    { launch: { parts: stubParts(2) } }
  )
  assert.deepEqual(result, { text: "Done" })
  assert.match(
    toolResults(mock)[0],
    /Scenes 1–2 .*: failed\. The server is limiting/
  )
})

test("workers can outlast the time a silent model gets", async (t) => {
  const { result } = await run(
    t,
    crew([build, "Done"], async ({ step }) => {
      await later(90)
      return step < 4
        ? [["list_files", { path: "." }]]
        : step < 5
          ? write
          : hand
    }),
    { launch: { parts: stubParts(2), idleTimeout: 250 } }
  )
  assert.deepEqual(result, { text: "Done" })
})

test("real parts of a storyboard are built and joined into the video", async (t) => {
  const at = await folder(t)
  await fs.mkdir(join(at.cwd, "edit"))
  await fs.writeFile(
    join(at.cwd, "edit/storyboard.json"),
    JSON.stringify({
      title: "Foxes",
      voice: "none",
      scenes: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
        id: "s" + n,
        say: "Scene " + n,
        show: "Words",
        seconds: 7,
      })),
    })
  )
  await fs.writeFile(join(at.cwd, "edit/shared.md"), "Red and white. Inter.")
  await storyboards.make(at.cwd)
  let failing = true
  const worker = ({ n, messages, names }) => {
    assert.ok(names.includes("add_shot"))
    // The second part gives up the first time it is built.
    if (n === 2 && failing) return "I give up"
    const results = messages.filter((m) => m.role === "tool")
    if (!results.length) return [["read_file", { path: "brief.md" }]]
    if (results.length > 1) return hand
    return [
      ...results[0].content.matchAll(
        /id="(p\d-s\d)" data-start="([\d.]+)" data-duration="([\d.]+)"/g
      ),
    ].map(([, id, start, duration]) => [
      "add_shot",
      {
        name: "TitleSlam",
        text: ["SCENE", id.toUpperCase()],
        at: Number(start),
        duration: Number(duration),
        id,
      },
    ])
  }
  const first = await run(t, crew([build, "Done"], worker), {
    at,
    elsewhere: true,
  })
  assert.deepEqual(first.result, { text: "Done" })
  const [report] = toolResults(first.mock)
  assert.match(report, /Scenes 1–4 .*: done/, report)
  assert.match(report, /Scenes 5–8 .*: failed/)
  assert.match(report, /Not everything is joined/)
  // The finished part is in the video already.
  const cut = () => fs.readFile(join(at.cwd, "index.html"), "utf8")
  assert.match(await cut(), /p1-s1/)
  assert.doesNotMatch(await cut(), /p2-s5/)

  // Asking again builds only what is missing.
  failing = false
  const again = await run(t, crew([build, "Done"], worker), {
    at,
    elsewhere: true,
  })
  assert.match(toolResults(again.mock)[0], /parts are joined in index\.html/)
  assert.deepEqual(
    lastWorkers(again.updates).map(({ label, status }) => [label, status]),
    [["Scenes 5–8", "completed"]]
  )
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8])
    assert.match(await cut(), new RegExp(`p${n < 5 ? 1 : 2}-s${n}`))
})

test("stop ends a request that is still waiting", async (t) => {
  const { result } = await run(t, [() => undefined], {
    started: (job, mock) => {
      const timer = setInterval(() => {
        if (!mock.chats().length) return
        clearInterval(timer)
        job.stop()
      }, 5)
    },
  })
  assert.deepEqual(result, { error: "Stopped" })
})

test("servers that reject the effort setting are asked again without it", async (t) => {
  const { result, mock } = await run(
    t,
    [
      (_, res) => {
        res.writeHead(400, { "content-type": "application/json" })
        res.end('{"error":{"message":"Unknown field reasoning_effort"}}')
      },
      "Hello",
    ],
    { launch: { effort: "high" } }
  )
  assert.deepEqual(result, { text: "Hello" })
  assert.equal(mock.chats()[0].body.reasoning_effort, "high")
  assert.equal(mock.chats()[1].body.reasoning_effort, undefined)
})

test("connection problems say what to do", async (t) => {
  const refused = await run(t, [
    (_, res) => {
      res.writeHead(401).end("{}")
    },
  ])
  assert.match(refused.result.error, /refused the API key/)
  const silent = await run(t, [() => undefined], {
    launch: { idleTimeout: 60 },
  })
  assert.match(silent.result.error, /stopped responding/)
})

test("a signed-in plan is never replaced by an API key in the environment", () => {
  const env = environment.cliEnvironment("/Users/test", {
    PATH: "/bin",
    ANTHROPIC_API_KEY: "sk-ant",
    ANTHROPIC_BASE_URL: "https://proxy.example.com",
    KEEP: "yes",
  })
  assert.equal(env.ANTHROPIC_API_KEY, undefined)
  assert.equal(env.ANTHROPIC_BASE_URL, undefined)
  assert.equal(env.KEEP, "yes")
})

test("every look shows how it moves in lines too short to cut", async () => {
  const fonts = JSON.parse(
    await fs.readFile(join(import.meta.dirname, "kit/fonts/fonts.json"), "utf8")
  ).map((face) => face.family)
  const light = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
  }
  for (const { name, moves } of await looksModule.looks()) {
    const text = await fs.readFile(
      join(import.meta.dirname, "kit/looks", name, "moves.md"),
      "utf8"
    )
    const lines = text.split("\n")
    const rules = lines.slice(0, lines.indexOf(""))
    assert.ok(moves.rules.length >= 4 && moves.rules.length <= 6, name)
    assert.ok(moves.never && moves.check, name)
    // Agents cut lines at about 80 characters.
    for (const line of rules) assert.ok(line.length <= 80, `${name}: ${line}`)
    for (const line of lines) assert.ok(line.length <= 110, `${name}: ${line}`)
    for (const color of [moves.bg, moves.ink, moves.accent])
      assert.match(color, /^#[0-9a-f]{6}$/i, name)
    const [a, b] = [light(moves.bg), light(moves.ink)]
    assert.ok(Math.max(a, b) / Math.min(a, b) >= 4.5, `${name} is hard to read`)
    assert.ok(fonts.includes(moves.font), `${name}: ${moves.font}`)
    // The code is the inside of one clip, so it can't change another part.
    const [markup, script, rest] = moves.code.split(/<script>|<\/script>/)
    assert.ok(script && !rest?.trim(), name)
    new Function(script)
    const css = (markup.match(/<style>([\s\S]*)<\/style>/)?.[1] ?? "").replace(
      /\/\*[\s\S]*?\*\//g,
      ""
    )
    for (const [, selector] of css.matchAll(/([^{}]+)\{[^{}]*\}/g))
      for (const one of selector.split(/,(?![^(]*\))/))
        assert.match(one.trim(), /^#part\b/, name)
    assert.doesNotMatch(
      moves.code,
      /Math\.random|Date\.now|setTimeout|@keyframes|transition:|https?:\/\/(?!www\.w3)|["'`](steps|cubicBezier|irregular|linear)\(/,
      name
    )
    if (!script.includes("scene3d(")) assert.match(script, /\bat\b/, name)
    const shown = await looksModule.command(["show", name.toLowerCase()])
    assert.ok(shown.startsWith(name + " ("))
    assert.ok(shown.indexOf(moves.rules[0]) < 160 && shown.includes(moves.code))
    assert.doesNotMatch(shown, /undefined/)
  }
  assert.match(await looksModule.command([]), /^looks list/)
  await assert.rejects(looksModule.command(["show", "Nope"]), /no look called/)
})

test("every built-in look has direction, an example and a preview", async () => {
  const all = await looksModule.looks()
  assert.equal(all.length, 40)
  assert.equal(new Set(all.map((look) => look.displayName)).size, 40)
  assert.equal(new Set(all.map((look) => look.example)).size, 40)
  for (const look of all) {
    assert.ok(look.summary && look.displayName && look.detail.length > 400)
    // The gallery sorts looks by group and says what each one suits.
    assert.match(
      look.group,
      /^(Graphic|Hand-made|Drawn|Screen|3D|Cinema)$/,
      look.name
    )
    assert.ok(look.best, look.name)
    // The prompt that "Try an example" fills in. It says how long to make it.
    assert.match(look.example, /\b\d+ seconds?\b/)
    assert.ok(look.example.length < 200 && !look.detail.includes("try:"))
    for (const file of ["preview.mp4", "preview.webp"])
      await fs.access(looksModule.lookFile(`/${look.name}/${file}`))
    const example = await fs.readFile(
      join(import.meta.dirname, "kit/looks", look.name, "example.html"),
      "utf8"
    )
    assert.match(example, /motion\(tl\)/)
    // anime.js ignores easing written as text, such as "steps(8)".
    assert.doesNotMatch(example, /["'`](steps|cubicBezier|irregular|linear)\(/)
    assert.ok(look.detail.includes(`looks/${look.name}/example.html`))
    assert.doesNotMatch(
      example,
      /Math\.random|Date\.now|https?:\/\/(?!www\.w3)/
    )
  }
  assert.equal(looksModule.lookFile("/SwissGrid/moves.md"), undefined)
  assert.equal(looksModule.lookFile("/SwissGrid/look.md"), undefined)
  assert.equal(looksModule.lookFile("/../preview.mp4"), undefined)
})

const stage = (body) => `<!doctype html>
<html>
  <body>
    <div id="root" data-composition-id="root" data-width="1920" data-height="1080" data-duration="6">
${body}
    </div>
  </body>
</html>
`
const take = `      <video id="take" class="clip" src="assets/clip.mp4" data-start="0" data-duration="6" data-media-start="2" data-track-index="0"></video>`
// A saved cutout stands in for the Vision helper, so these run anywhere.
async function cutWithFootage(t, body = take) {
  const dir = await fs.mkdtemp(join(tmpdir(), "effects-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  await fs.mkdir(join(dir, "assets"))
  await fs.mkdir(join(dir, "edit/fx"), { recursive: true })
  await fs.writeFile(join(dir, "assets/clip.mp4"), "")
  await fs.writeFile(join(dir, "edit/fx/clip-d05695_0_9.js"), "")
  await fs.writeFile(join(dir, "index.html"), stage(body))
  return { dir, read: () => fs.readFile(join(dir, "index.html"), "utf8") }
}

test("every effect is described, drawn and has a preview", async () => {
  const engine = await fs.readFile(
    join(import.meta.dirname, "kit/lib/effects.js"),
    "utf8"
  )
  assert.doesNotMatch(
    engine,
    /Math\.random|Date\.now|setTimeout|https?:\/\/(?!www\.w3)/
  )
  const looks = (await looksModule.looks()).map((look) => look.name)
  for (const item of effectsModule.catalogue) {
    assert.ok(item.title && item.summary && item.words && item.example.length)
    assert.ok(engine.includes(`define("${item.name}"`), item.name)
    assert.ok(!looks.includes(item.name))
    if (item.sound)
      await fs.access(join(import.meta.dirname, "kit/sfx", item.sound))
    for (const file of ["preview.mp4", "preview.webp"])
      await fs.access(effectsModule.effectFile(`/${item.name}/${file}`))
  }
  assert.equal(effectsModule.effectFile("/Orbit/effects.json"), undefined)
  assert.equal(effectsModule.effectFile("/../preview.mp4"), undefined)
})

test("effects are added above footage and under captions, then removed", async (t) => {
  const caption = `      <div id="caption" class="clip" data-start="0" data-duration="2" data-track-index="1">Hello</div>`
  const { dir, read } = await cutWithFootage(t, take + "\n" + caption)
  const before = await read()
  const made = await effectsModule.add(dir, {
    name: "behindword",
    at: 4.5,
    text: ["A < B"],
  })
  const html = await read()
  assert.equal(made.id, "behind-word-1")
  assert.match(html, /data-start="4\.5"\s+data-duration="1\.5"/)
  assert.match(html, />A &lt; B</)
  assert.ok(html.indexOf('id="take"') < html.indexOf('id="behind-word-1"'))
  assert.ok(html.indexOf('id="behind-word-1"') < html.indexOf('id="caption"'))
  assert.ok(
    html.indexOf("edit/fx/clip-d05695_0_9.js") <
      html.indexOf("edit/lib/effects.js")
  )
  for (const file of ["edit/lib/effects.js", "edit/sfx/impact.ogg"])
    await fs.access(join(dir, file))
  // Adding again with the same id replaces it, and scripts load only once.
  await effectsModule.add(dir, {
    name: "Stamp",
    at: 1,
    text: "NO",
    id: "behind-word-1",
    sound: false,
  })
  const next = await read()
  assert.equal(next.match(/id="behind-word-1/g).length, 1)
  assert.equal(next.match(/lib\/effects\.js/g).length, 1)
  assert.match(next, /data-effect="Stamp"/)
  const crowded = await effectsModule.add(dir, {
    name: "Stamp",
    at: 2,
    text: "YES",
    id: "second",
  })
  assert.match(crowded.text, /overlaps behind-word-1 \(1s to/)
  await effectsModule.remove(dir, "second")
  await effectsModule.remove(dir, "behind-word-1")
  assert.ok(
    (await read()).startsWith(before.slice(0, before.indexOf("  </body>")))
  )
})

test("effects explain what is wrong and leave the cut alone", async (t) => {
  const { dir, read } = await cutWithFootage(t)
  const before = await read()
  for (const [options, message] of [
    [{ name: "Explode", at: 1 }, /no effect called Explode.*BehindWord/],
    [{ name: "Stamp", at: 1 }, /needs words/],
    [{ name: "Stamp", at: 9, text: "NO" }, /between 0 and 6/],
    [{ name: "Stamp", at: 1, text: "NO", accent: "red" }, /six hex digits/],
    [{ name: "Stamp", at: 1, text: "NO", id: "take" }, /already used/],
    [{ name: "Stamp", at: 1, text: "NO", duration: 60 }, /between 0\.5 and 20/],
  ])
    await assert.rejects(effectsModule.add(dir, options), message)
  assert.equal(await read(), before)
  const empty = await cutWithFootage(t, "")
  await assert.rejects(
    effectsModule.add(empty.dir, { name: "PunchIn", at: 1 }),
    /no footage at that time/
  )
})

// Tests give the same result whether or not this Mac has Kokoro.
const downloaded = kokoro.folder()
process.env.MOTIONSMITH_VOICES = join(tmpdir(), "no-kokoro-here")

// Recording is tested only where the Mac has its voices and helper.
const board = {
  title: "Test",
  voice: "Samantha",
  scenes: [
    { id: "Hook!", say: "Your coffee is cooling — fast.", show: "Cup" },
    { id: "beat", show: "A lid", seconds: 2 },
    { id: "hook", narration: "Put a lid on it.", visual: "Lid" },
  ],
}
async function boardFolder(t, data = board) {
  const dir = await fs.mkdtemp(join(tmpdir(), "storyboard-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  await fs.mkdir(join(dir, "edit"))
  await fs.writeFile(
    join(dir, "edit/storyboard.json"),
    typeof data === "string" ? data : JSON.stringify(data)
  )
  return dir
}

test("a storyboard is read whatever small differences it has", async (t) => {
  const {
    board: read,
    approved,
    seconds,
    duration,
  } = await storyboards.status(await boardFolder(t))
  assert.deepEqual(
    read.scenes.map((s) => [s.id, s.say, s.show, s.seconds]),
    [
      ["hook", "Your coffee is cooling — fast.", "Cup", undefined],
      ["beat", "", "A lid", 2],
      ["hook-2", "Put a lid on it.", "Lid", undefined],
    ]
  )
  assert.equal(approved, false)
  assert.equal(seconds[1], 2)
  assert.ok(Math.abs(seconds.reduce((a, b) => a + b) - duration) < 0.02)
  // A file that is missing or half written is not an error in the chat.
  assert.equal(await storyboards.status(await boardFolder(t, '{"sce')), null)
  assert.equal(await storyboards.status(tmpdir()), null)
  assert.deepEqual(
    [{ size: "9:16" }, { size: "1080x1350" }, { size: "0x0" }].map((d) => {
      const { width, height } = storyboards.clean({ ...d, scenes: [] })
      return [width, height]
    }),
    [
      [1080, 1920],
      [1080, 1350],
      [1920, 1080],
    ]
  )
})

test("a scene can have its own look, shots and effects", async (t) => {
  const plain = [{ id: "one", say: "One", show: "A cup" }]
  const dir = await boardFolder(t, {
    look: "#SwissGrid",
    voice: "none",
    scenes: [
      { ...plain[0], look: "swissgrid", use: [] },
      { id: "two", show: "Inside", look: "# Blueprint", use: "BarRise" },
      {
        id: "three",
        show: "End",
        look: 7,
        use: ["EndCard", "## EndCard", null, "A", "B", "C", "D"],
      },
    ],
  })
  const { board: read } = await storyboards.status(dir)
  assert.equal(read.look, "#SwissGrid")
  assert.deepEqual(
    read.scenes.map((s) => [s.look, s.use]),
    [
      // The same as the main look, so it follows when that changes.
      [undefined, undefined],
      ["Blueprint", ["BarRise"]],
      [undefined, ["EndCard", "A", "B", "C"]],
    ]
  )
  // Whoever builds the video finds the look on every scene.
  const made = await storyboards.make(dir)
  assert.deepEqual(
    made.scenes.map((s) => [s.look, s.use]),
    [
      ["SwissGrid", undefined],
      ["Blueprint", ["BarRise"]],
      ["SwissGrid", ["EndCard", "A", "B", "C"]],
    ]
  )
  // Approved shots come with the command that adds them at the right time.
  const [one, two, three] = made.scenes
  // How a look moves comes before the first scene that has it.
  assert.deepEqual(one.run, ["looks show SwissGrid"])
  assert.equal(two.run[0], "looks show Blueprint")
  assert.match(
    two.run[1],
    new RegExp(`^shots add BarRise --at ${two.start} --for ${two.duration} --`)
  )
  // The scene's own colours, with the accent and font of the main look.
  const { accent, font } = await looksModule.palette("SwissGrid")
  assert.ok(
    two.run[1].includes(
      ` --look Blueprint --accent "${accent}" --font "${font}" (`
    )
  )
  assert.equal(three.run.length, 1)
  assert.match(three.run[0], /^shots add EndCard .* --look SwissGrid \(/)
  assert.match(storyboards.summary(made), /\n {2}shots add BarRise --at/)
  assert.equal((await storyboards.status(dir)).approved, true)
  // Reading what was saved changes nothing, or the approval would be lost.
  assert.deepEqual(storyboards.clean(read), read)
  // Storyboards from before this keep their approval.
  assert.deepEqual(storyboards.clean({ scenes: plain }).scenes, plain)
})

test("shots share a scene, and a transition covers its start", async (t) => {
  const dir = await boardFolder(t, {
    voice: "none",
    scenes: [
      { id: "one", show: "A", seconds: 4 },
      {
        id: "two",
        show: "B",
        seconds: 6,
        use: ["ShapeWipe", "barrise", "DataStory", "BigCount"],
      },
    ],
  })
  const [, two] = (await storyboards.make(dir)).scenes
  assert.deepEqual(
    two.run.map((command) => command.split(" --text")[0]),
    [
      "shots add ShapeWipe --at 3.5",
      "shots add BarRise --at 4 --for 3",
      "shots add BigCount --at 7 --for 3",
    ]
  )
})

test("an edit never overwrites a newer storyboard", async (t) => {
  const dir = await boardFolder(t)
  const first = await storyboards.status(dir)
  const next = await storyboards.save(
    dir,
    { ...first.board, title: "Mine" },
    first.key
  )
  assert.equal(next.board.title, "Mine")
  await assert.rejects(
    storyboards.save(dir, { ...first.board, title: "Late" }, first.key),
    /changed while/
  )
  assert.equal((await storyboards.status(dir)).board.title, "Mine")
})

test("a storyboard without a voice keeps the planned length of every scene", async (t) => {
  const scenes = [
    { id: "hook", say: "Mac Studio", show: "Logo", seconds: 2.5 },
    { id: "box", say: "The box", show: "Box", seconds: 95 },
    { id: "guess", say: "First look", show: "Lift" },
    { id: "end", say: "Ready", show: "Desk", seconds: 4 },
  ]
  const dir = await boardFolder(t, { voice: "none", scenes })
  const shown = await storyboards.status(dir)
  const made = await storyboards.make(dir)
  // Only the scene without a length is timed by its words.
  const guess = made.scenes[2].duration
  assert.ok(guess >= 1.2 && guess < 3)
  assert.deepEqual(
    made.scenes.map((s) => s.duration),
    [2.5, 95, guess, 4]
  )
  assert.ok(Math.abs(made.duration - (101.5 + guess)) < 0.02)
  // The user approves the same times they get.
  assert.ok(Math.abs(shown.duration - made.duration) < 0.02)
  // Words still arrive at reading speed in a long scene.
  assert.ok(made.scenes[1].words.at(-1)[2] < made.scenes[1].start + 3)
  for (const s of made.scenes)
    for (const [, from, to] of s.words)
      assert.ok(from >= s.start && to >= from && to <= s.start + s.duration)
  // A voice decides instead, but the lengths are there if the user changes back.
  const read = storyboards.clean({ voice: "Samantha", scenes })
  assert.ok(storyboards.plan(read).duration < 12)
  assert.equal(read.scenes[1].seconds, 95)
})

test("a silent storyboard still times its words", async (t) => {
  const dir = await boardFolder(t, { ...board, voice: "none" })
  const made = await storyboards.make(dir)
  assert.equal(made.audio.length, 0)
  assert.equal(made.wordTimes, "estimated")
  assert.equal(made.scenes[1].start, made.scenes[0].duration)
  assert.equal((await storyboards.status(dir)).approved, true)
})

test("word times follow the spelling in the script", () => {
  const marks = [
    { at: 0, length: 5, offset: 0 },
    { at: 6, length: 1, offset: 48000 },
    { at: 8, length: 2, offset: 96000 },
    { at: 13, length: 3, offset: 192000 },
  ]
  assert.deepEqual(
    voice.markedWords("Ready 9:30 — now!", {
      marks,
      rate: 24000,
      bytesPerFrame: 4,
      duration: 2.5,
    }),
    [
      { text: "Ready", start: 0, end: 0.5 },
      { text: "9:30", start: 0.5, end: 2 },
      { text: "now!", start: 2, end: 2.5 },
    ]
  )
  // A voice that reports no times, or few, is not treated as exact.
  const none = { marks: [], rate: 24000, bytesPerFrame: 4, duration: 2 }
  assert.equal(voice.heard("Your coffee is cooling.", none), undefined)
  const all = [0, 5, 12, 15].map((at, i) => ({
    at,
    length: 2,
    offset: i * 9600,
  }))
  const few = { ...none, marks: all.slice(0, 1) }
  assert.equal(voice.heard("Your coffee is cooling.", few), undefined)
  const some = voice.heard("Your coffee is cooling.", { ...none, marks: all })
  assert.equal(some.length, 4)
  const words = voice.estimateWords("One, two. Three", 1, 3)
  assert.equal(words[0].start, 1)
  assert.equal(words[2].end, 3)
  assert.ok(words[1].start > words[0].end)
})

test(
  "each line is recorded once and approval follows the text",
  {
    skip:
      process.platform !== "darwin" ||
      !existsSync(join(import.meta.dirname, "dist/speak")),
  },
  async (t) => {
    const dir = await boardFolder(t)
    const made = await storyboards.make(dir)
    // Older versions of macOS may not say when each word is spoken.
    assert.match(made.wordTimes, /^(exact|estimated)$/)
    t.diagnostic(`word times are ${made.wordTimes}`)
    assert.equal(made.audio.length, 2)
    const [first, beat, last] = made.scenes
    assert.equal(first.voice.start, 0.3)
    assert.deepEqual(
      first.words.map((w) => w[0]),
      ["Your", "coffee", "is", "cooling", "fast."]
    )
    assert.ok(first.words.at(-1)[2] <= first.duration)
    assert.equal(beat.duration, 2)
    assert.ok(last.words[0][1] >= last.voice.start)
    const state = await storyboards.status(dir)
    assert.equal(state.approved, true)
    assert.equal(state.duration, made.duration)
    const files = async () => (await fs.readdir(join(dir, "edit/voice"))).sort()
    const before = await files()
    const changed = structuredClone(state.board)
    changed.scenes[0].say = "Your tea is cooling."
    const saved = await storyboards.save(dir, changed, state.key)
    assert.equal(saved.approved, false)
    await storyboards.make(dir)
    // The old line stays, so undoing the cut still finds its sound.
    assert.equal((await files()).length, before.length + 2)
    await assert.rejects(
      storyboards.make(dir, { voice: "Nobody" }),
      /no voice called Nobody/
    )
  }
)

test("a connection's speech model reads with its own key", async (t) => {
  const { root } = await folder(t)
  const requests = []
  const http = createServer(async (req, res) => {
    let body = ""
    for await (const chunk of req) body += chunk
    requests.push({ url: req.url, key: req.headers.authorization, body })
    if (req.url === "/v1/audio/voices")
      return res.end(JSON.stringify({ voices: ["af_heart"] }))
    // One second of a quiet tone.
    const sound = Buffer.alloc(44 + 48000)
    sound.write("RIFF")
    sound.writeUInt32LE(36 + 48000, 4)
    sound.write("WAVEfmt ", 8)
    sound.writeUInt32LE(16, 16)
    sound.writeUInt16LE(1, 20)
    sound.writeUInt16LE(1, 22)
    sound.writeUInt32LE(24000, 24)
    sound.writeUInt32LE(48000, 28)
    sound.writeUInt16LE(2, 32)
    sound.writeUInt16LE(16, 34)
    sound.write("data", 36)
    sound.writeUInt32LE(48000, 40)
    for (let i = 0; i < 24000; i++)
      sound.writeInt16LE(Math.round(9000 * Math.sin(i / 9)), 44 + i * 2)
    res.end(sound)
  })
  await new Promise((done) => http.listen(0, "127.0.0.1", done))
  t.after(() => http.close())
  const store = createConnections({ dir: root, vault })
  const saved = await store.save({
    name: "Speech",
    baseURL: "http://127.0.0.1:" + http.address().port,
    key: "sk-voice",
    models: [{ id: "kokoro" }, { id: "org/chat" }],
  })
  const all = await voice.voices(store)
  assert.deepEqual(
    all.filter((v) => v.source).map((v) => [v.id, v.name, v.source]),
    [[saved.id + "/kokoro#af_heart", "af_heart", "Speech"]]
  )
  const dir = await boardFolder(t, { ...board, voice: "af_heart" })
  const made = await storyboards.make(dir, { store })
  assert.equal(made.wordTimes, "estimated")
  assert.ok(Math.abs(made.scenes[0].voice.duration - 1) < 0.05)
  const sent = requests.filter((r) => r.url === "/v1/audio/speech")
  assert.equal(sent.length, 2)
  assert.ok(sent.every((r) => r.key === "Bearer sk-voice"))
  assert.equal(JSON.parse(sent[0].body).voice, "af_heart")
  // Outside the app there is no key, so say who can use it.
  await assert.rejects(storyboards.make(dir), /only the app can use it/)
})

test("Kokoro is told how to say numbers, prices and short forms", () => {
  const said = (text) => kokoro.readWords(text).map((w) => w.said)
  assert.deepEqual(said("$5 million in 1999, £2bn by 2026"), [
    "5",
    "million dollars",
    "in",
    "nineteen ninety nine",
    "2 billion pounds",
    "by",
    "twenty twenty six",
  ])
  assert.deepEqual(said("$3.50, $1, the 1990s, 2005 and 10–20%"), [
    "3 dollars fifty",
    "1 dollar",
    "the",
    "nineteen nineties",
    "2005",
    "and",
    "10 to 20%",
  ])
  // Words keep their spelling, and every pause is kept.
  assert.deepEqual(
    kokoro
      .readWords("Dr. Lee said it’s fast—too fast! → “Really?” Yes — go.")
      .map((w) => [w.text, w.said, w.pause]),
    [
      ["Dr.", "doctor", ""],
      ["Lee", "Lee", ""],
      ["said", "said", ""],
      ["it’s", "it's", ""],
      ["fast—", "fast", "—"],
      ["too", "too", ""],
      ["fast!", "fast", "!"],
      ["“Really?”", "Really", "?"],
      ["Yes", "Yes", "—"],
      ["go.", "go", "."],
    ]
  )
})

test("sounds that run together still belong to their words", async () => {
  assert.deepEqual(
    kokoro
      .shareSounds("wˈʌn ʌvðə bˈɛst ɪnðə", [
        "wˈʌn",
        "ʌv",
        "ðə",
        "bˈɛst",
        "ɪn",
        "ðə",
      ])
      .map((s) => s.trim()),
    ["wˈʌn", "ʌv", "ðə", "bˈɛst", "ɪn", "ðə"]
  )
  // Long scripts are read in parts that end where a sentence does.
  const words = await kokoro.sounds(
    kokoro.readWords("One two three four five. ".repeat(40)),
    "a",
    async (text) => [text]
  )
  const parts = kokoro.passages(words)
  assert.ok(parts.length > 1)
  assert.equal(parts.flat().length, 200)
  assert.ok(parts.every((p) => p.at(-1).pause === "."))
  assert.ok(
    parts.every((p) => p.reduce((n, w) => n + w.sounds.length + 2, 0) <= 380)
  )
})

test(
  "a damaged voice download is never kept",
  { skip: process.arch !== "arm64" },
  async (t) => {
    const dir = await fs.mkdtemp(join(tmpdir(), "kokoro-"))
    const before = process.env.MOTIONSMITH_VOICES
    process.env.MOTIONSMITH_VOICES = dir
    const good = Buffer.from("a voice")
    let body = Buffer.from("a VOICE")
    let requests = 0
    const http = createServer((req, res) => {
      requests++
      res.end(body)
    })
    await new Promise((done) => http.listen(0, "127.0.0.1", done))
    t.after(async () => {
      process.env.MOTIONSMITH_VOICES = before
      http.close()
      await fs.rm(dir, { recursive: true, force: true })
    })
    const options = {
      from: `http://127.0.0.1:${http.address().port}/`,
      files: [
        {
          name: "voice.bin",
          size: good.length,
          sha256: createHash("sha256").update(good).digest("hex"),
        },
      ],
    }
    await assert.rejects(kokoro.install(options), /damaged/)
    body = Buffer.alloc(200000)
    await assert.rejects(kokoro.install(options), /not the file/)
    assert.deepEqual(await fs.readdir(kokoro.folder()), [])
    body = good
    const seen = []
    await kokoro.install({ ...options, progress: (n) => seen.push(n) })
    assert.equal(seen.at(-1), good.length)
    assert.deepEqual(
      await fs.readFile(join(kokoro.folder(), "voice.bin")),
      good
    )
    // What is already here is not downloaded again.
    await kokoro.install(options)
    assert.equal(requests, 3)
    assert.equal(await kokoro.installed(), false)
    await assert.rejects(
      voice.chooseVoice("kokoro/af_heart"),
      /aren’t on this Mac/
    )
  }
)

test(
  "Kokoro reads a line and says when each word is spoken",
  { skip: !existsSync(join(downloaded, "kokoro-v1.0.onnx")) },
  async (t) => {
    const before = process.env.MOTIONSMITH_VOICES
    process.env.MOTIONSMITH_VOICES = dirname(downloaded)
    t.after(() => (process.env.MOTIONSMITH_VOICES = before))
    const dir = await boardFolder(t, { ...board, voice: "George" })
    const made = await storyboards.make(dir)
    assert.equal(made.voice, "George")
    assert.equal(made.wordTimes, "exact")
    const [first] = made.scenes
    assert.deepEqual(
      first.words.map((w) => w[0]),
      ["Your", "coffee", "is", "cooling", "fast."]
    )
    first.words.reduce((at, [, start, end]) => {
      assert.ok(start >= at && end > start)
      return start
    }, 0.3)
    assert.ok(first.words.at(-1)[2] <= first.duration)
  }
)

async function blankVideo(t, body = "") {
  const dir = await fs.mkdtemp(join(tmpdir(), "shots-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  await fs.writeFile(
    join(dir, "index.html"),
    `<!doctype html><html><head><style>body{margin:0}</style></head><body>\n<div id="stage" data-composition-id="stage" data-start="0" data-width="1920" data-height="1080" data-duration="0">${body}\n</div></body></html>\n`
  )
  return { dir, read: () => fs.readFile(join(dir, "index.html"), "utf8") }
}

test("every shot is described, drawn and has a preview", async () => {
  const engine = await fs.readFile(
    join(import.meta.dirname, "kit/lib/shots.js"),
    "utf8"
  )
  assert.doesNotMatch(
    engine,
    /Math\.random|Date\.now|setTimeout|requestAnimationFrame|https?:\/\/(?!www\.w3)/
  )
  assert.equal(shotsModule.catalogue.length, 42)
  const taken = new Set([
    ...(await looksModule.looks()).map((look) => look.name),
    ...effectsModule.catalogue.map((effect) => effect.name),
  ])
  for (const item of shotsModule.catalogue) {
    assert.ok(item.title && item.summary && item.words && item.font)
    assert.ok(item.group, item.name)
    assert.ok(item.transition || item.example.length)
    // The engine times each shot for the length the catalogue gives.
    assert.ok(
      engine.includes(`define("${item.name}", ${item.duration},`),
      item.name
    )
    assert.ok(!taken.has(item.name), item.name + " is used twice")
    taken.add(item.name)
    if (item.sound)
      await fs.access(join(import.meta.dirname, "kit/sfx", item.sound))
    for (const file of ["preview.mp4", "preview.webp"])
      await fs.access(shotsModule.shotFile(`/${item.name}/${file}`))
  }
  assert.equal(shotsModule.shotFile("/TitleSlam/shots.json"), undefined)
  assert.equal(shotsModule.shotFile("/../preview.mp4"), undefined)
})

test("shots follow each other, share colours and can be replaced", async (t) => {
  const { dir, read } = await blankVideo(t)
  const first = await shotsModule.add(dir, {
    name: "titleslam",
    text: ["A < B", "Go"],
    background: "#101418",
    accent: "#38e08b",
    font: "outfit",
  })
  assert.equal(first.id, "title-slam-1")
  await shotsModule.add(dir, { name: "BigCount", text: "84%|of orders" })
  await shotsModule.add(dir, { name: "ShapeWipe", at: 2 })
  await shotsModule.add(dir, { name: "EndCard", text: "Northwind" })
  const html = await read()
  // One after another, and the video is as long as its shots.
  assert.match(html, /data-composition-id="stage"[^>]*data-duration="9"/)
  assert.match(html, /id="big-count-1"[^>]*data-start="2\.5"/)
  assert.match(html, /id="end-card-1"[^>]*data-start="5\.5"/)
  assert.match(html, />A &lt; B\nGo</)
  // Dark background, light words, and the next shots match.
  assert.equal(html.match(/data-bg="#101418"/g).length, 4)
  assert.equal(html.match(/data-ink="#ffffff"/g).length, 4)
  assert.equal(html.match(/data-font="Outfit"/g).length, 4)
  assert.match(html, /font-family: "Outfit"/)
  // The transition stays above shots that are added later.
  assert.ok(html.indexOf('id="end-card-1"') < html.indexOf('id="shape-wipe-1"'))
  assert.equal(html.match(/src="edit\/lib\/shots\.js"/g).length, 1)
  assert.equal(html.match(/<script>window\.__timelines/g).length, 1)
  for (const file of ["edit/lib/shots.js", "edit/sfx/impact.ogg"])
    await fs.access(join(dir, file))
  // New words keep the time, length and colours.
  await shotsModule.add(dir, {
    name: "BigCount",
    id: "big-count-1",
    text: "91%|of orders",
  })
  const next = await read()
  assert.equal(next.match(/id="big-count-1"/g).length, 1)
  assert.match(next, /id="big-count-1"[^>]*data-start="2\.5"/)
  assert.match(next, /91%/)
  assert.doesNotMatch(next, /84%/)
  await shotsModule.remove(dir, "shape-wipe-1")
  assert.doesNotMatch(await read(), /shape-wipe-1/)
})

test("a shot takes a look's colours, and a number its start", async (t) => {
  const { dir, read } = await blankVideo(t)
  const { bg, ink, font } = await looksModule.palette("blueprint")
  const add = (args) => shotsModule.command([...args, "--video", dir])
  const words = ["--title", "Today", "--text", "4,250|books"]
  await add(
    ["add", "BigCount", ...words, "--from", "40", "--look", "Blueprint"].concat(
      "--accent",
      "#ff0000"
    )
  )
  const html = await read()
  for (const value of [
    `data-bg="${bg}"`,
    `data-ink="${ink}"`,
    `data-font="${font}"`,
    `data-accent="#ff0000"`,
    `data-title="Today"`,
    `data-from="40"`,
  ])
    assert.ok(html.includes(value), value)
  // New words keep the start of the count.
  await add(["add", "BigCount", "--id", "big-count-1", "--text", "5,000|books"])
  assert.match(await read(), /data-from="40"[^>]*>5,000/)
  await assert.rejects(
    add(["add", "BigCount", ...words, "--from", "few"]),
    /plain number/
  )
  await assert.rejects(
    add(["add", "BigCount", ...words, "--look", "Nope"]),
    /no look called Nope.*Blueprint/
  )
})

test("shots go above footage and under captions", async (t) => {
  const { dir, read } = await blankVideo(
    t,
    `\n${take}\n      <div id="caption" class="clip" data-start="0" data-duration="2" data-track-index="1">Hello</div>`
  )
  await shotsModule.add(dir, { name: "BigCount", at: 1, text: "3x|faster" })
  const html = await read()
  assert.ok(html.indexOf('id="take"') < html.indexOf('id="big-count-1"'))
  assert.ok(html.indexOf('id="big-count-1"') < html.indexOf('id="caption"'))
  assert.match(html, /id="big-count-1"[^>]*data-track-index="2"/)
})

test("shots explain what is wrong and leave the video alone", async (t) => {
  const { dir, read } = await blankVideo(
    t,
    `<h1 id="mine" class="clip" data-start="0" data-duration="1" data-track-index="0">Hi</h1>`
  )
  const before = await read()
  for (const [options, message] of [
    [{ name: "Explode" }, /no shot called Explode.*TitleSlam/],
    [{ name: "TitleSlam" }, /needs words/],
    [{ name: "WordTunnel", text: "One" }, /more than one line/],
    [{ name: "BarRise", text: "Mon: 1|Tuesday" }, /number on every line/],
    [{ name: "ShapeWipe" }, /Give the start/],
    [{ name: "TitleSlam", text: "Hi", accent: "red" }, /six hex digits/],
    [
      { name: "TitleSlam", text: "Hi", font: "Comic Sans" },
      /one of these fonts/,
    ],
    [{ name: "TitleSlam", text: "Hi", id: "mine" }, /already used/],
    [{ name: "TitleSlam", text: "Hi", duration: 60 }, /between 0\.5 and 20/],
    [{ name: "PhoneTilt", text: "../secret.png|Hi" }, /find the picture/],
  ])
    await assert.rejects(shotsModule.add(dir, options), message)
  assert.equal(await read(), before)
})
