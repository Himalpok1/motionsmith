import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { promises as fs } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"

const require = createRequire(import.meta.url)
const { Projects, atomic } = require("./projects.cjs")
const { inputs, revisionOf } = require("./inputs.cjs")
const { identify, renders, publish } = require("./export-cache.cjs")
const { variation } = require("./variations.cjs")
const { timeline } = require("./timeline.cjs")
const { capture, snapshot, history, restoreFiles } = require("./history.cjs")

async function folder(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), "motionsmith-trust-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return dir
}
async function put(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    await fs.mkdir(dirname(join(dir, name)), { recursive: true })
    await fs.writeFile(join(dir, name), text)
  }
}
const stage = (inside = "") =>
  '<div data-composition-id="stage" data-duration="6" data-width="640" data-height="360">' +
  inside +
  "</div>"
// The same tags the kit writes when a shot and an effect are used.
const shot =
  '<script src="edit/lib/shots/BigCount.js"></script><link rel="stylesheet" href="edit/lib/shots/shots.css">'
const effect = '<script src="edit/lib/effects/PunchIn.js"></script>'

async function cut(t, html, files) {
  const root = await folder(t)
  const library = await new Projects(root).open()
  const id = randomUUID()
  const parent = await library.ensureProject("Weekly")
  const dir = join(parent, "Videos", "Original")
  await put(dir, { "index.html": html, ...files })
  await atomic(join(dir, "video.json"), { id, title: "Original" })
  await atomic(
    join(dir, "conversation.jsonl"),
    JSON.stringify({ text: "Brief", assets: [], role: "user" }) + "\n"
  )
  library.records.set(id, {
    dir,
    video: {
      id,
      project: "Weekly",
      title: "Original",
      duration: 6,
      messages: [{ text: "Brief", assets: [], role: "user" }],
    },
  })
  return { library, id, dir }
}

const kit = {
  "edit/lib/shots/BigCount.js": "window.BigCount = 1",
  "edit/lib/shots/shots.css": ".shot{background:url(../paper.svg)}",
  "edit/lib/paper.svg": "<svg/>",
  "edit/lib/effects/PunchIn.js": "window.PunchIn = 1",
}
for (const [name, tags, wanted] of [
  ["neither a shot nor an effect", "", []],
  [
    "a shot",
    shot,
    [
      "edit/lib/paper.svg",
      "edit/lib/shots/BigCount.js",
      "edit/lib/shots/shots.css",
    ],
  ],
  ["an effect", effect, ["edit/lib/effects/PunchIn.js"]],
  ["a shot and an effect", shot + effect, Object.keys(kit).sort()],
])
  test(`a variation with ${name} works without the original`, async (t) => {
    const { library, id, dir } = await cut(t, stage(tags), kit)
    const copy = await variation(library, id)
    const made = library.records.get(copy.id).dir
    await fs.rm(dir, { recursive: true })
    const { files, missing } = await inputs(
      made,
      await fs.readFile(join(made, "index.html"), "utf8")
    )
    assert.deepEqual(missing, [])
    assert.deepEqual([...files].sort(), wanted)
    for (const file of wanted)
      assert.equal(await fs.readFile(join(made, file), "utf8"), kit[file])
  })

test("a variation names the file that is missing and leaves the original", async (t) => {
  const { "edit/lib/shots/BigCount.js": _, ...rest } = kit
  const { library, id, dir } = await cut(t, stage(shot), rest)
  const before = library.records.size
  await assert.rejects(variation(library, id), /BigCount\.js/)
  assert.equal(library.records.size, before)
  assert.equal(await fs.readFile(join(dir, "index.html"), "utf8"), stage(shot))
  assert.deepEqual(await fs.readdir(dirname(dir)), ["Original"])
})

test("changing only a linked file makes the finished video out of date", async (t) => {
  const dir = await folder(t)
  await put(dir, { "index.html": stage(shot), ...kit })
  const html = stage(shot)
  const revision = await revisionOf(dir, html)
  const first = await identify(dir, "1")

  // Talking about a video, looking at frames and unrelated notes don't count.
  await put(dir, {
    "conversation.jsonl": "hello",
    "video.json": "{}",
    "edit/frames/a.png": "picture",
    "edit/notes.txt": "nothing",
  })
  assert.deepEqual(await identify(dir, "1"), first)
  assert.equal(await revisionOf(dir, html), revision)
  assert.notEqual((await identify(dir, "2")).key, first.key)

  await put(dir, { "edit/lib/shots/shots.css": ".shot{color:red}" })
  assert.notEqual((await identify(dir, "1")).key, first.key)
  assert.notEqual(await revisionOf(dir, html), revision)
  await put(dir, {
    "edit/lib/shots/shots.css": kit["edit/lib/shots/shots.css"],
  })
  assert.deepEqual(await identify(dir, "1"), first)
})

test("an earlier version comes back with the files it was made from", async (t) => {
  const dir = await folder(t)
  const html = stage(shot)
  await put(dir, { "index.html": html, ...kit })
  await snapshot(dir, "agent", await capture(dir, html))
  await put(dir, { "edit/lib/shots/shots.css": ".shot{color:red}" })
  const [saved] = await history(dir)
  await restoreFiles(dir, saved)
  assert.equal(
    await fs.readFile(join(dir, "edit/lib/shots/shots.css"), "utf8"),
    kit["edit/lib/shots/shots.css"]
  )
})

test("changes made in one go are undone in one go", async (t) => {
  const dir = await folder(t)
  const html = stage(
    '<p id="a" data-start="0" data-track-index="1" data-duration="2">One</p>' +
      '<p id="b" data-start="3" data-track-index="1" data-duration="2">Two</p>'
  )
  await put(dir, { "index.html": html })
  const record = { dir, video: { duration: 6, messages: [] } }
  const { revision, clips } = await timeline(record)
  const changes = clips.map((c, n) => ({ ...c, text: "New " + n }))
  // One bad change stops all of them.
  await assert.rejects(
    timeline(record, {
      revision,
      action: "batch",
      changes: [changes[0], { ...changes[1], start: -1 }],
    })
  )
  assert.equal(await fs.readFile(join(dir, "index.html"), "utf8"), html)
  await timeline(record, { revision, action: "batch", changes })
  const edited = await timeline(record)
  assert.deepEqual(
    edited.clips.map((c) => c.text),
    ["New 0", "New 1"]
  )
  await timeline(record, { revision: edited.revision, action: "undo" })
  assert.equal(await fs.readFile(join(dir, "index.html"), "utf8"), html)
  assert.equal((await timeline(record)).canUndo, false)
})

test("finished videos are kept by version, and a chosen file is replaced whole", async (t) => {
  const dir = await folder(t)
  const store = renders(join(dir, "renders"))
  const key = "a".repeat(64)
  assert.equal(await store.find(key), null)
  const tmp = await store.temporary()
  await fs.writeFile(tmp, "video")
  const kept = await store.keep(key, tmp)
  assert.equal(await store.find(key), kept)
  assert.equal(await store.find("b".repeat(64)), null)
  const chosen = join(dir, "mine.mp4")
  await fs.writeFile(chosen, "older")
  await publish(kept, chosen)
  assert.equal(await fs.readFile(chosen, "utf8"), "video")
  // Editing the exported copy elsewhere never reaches the kept one.
  await fs.writeFile(chosen, "changed")
  assert.equal(await fs.readFile(kept, "utf8"), "video")
  await assert.rejects(publish(join(dir, "gone.mp4"), chosen))
  assert.equal(await fs.readFile(chosen, "utf8"), "changed")
  assert.deepEqual((await fs.readdir(dir)).sort(), ["mine.mp4", "renders"])
})

test("a phone that asks a thousand times leaves nothing on its connection", async () => {
  const { EventEmitter } = require("node:events")
  const { pause } = require("./waiting.cjs")
  const socket = new EventEmitter()
  const waiting = new Set()
  const timers = () =>
    process.getActiveResourcesInfo().filter((r) => r === "Timeout").length
  const before = timers()
  for (let n = 0; n < 1000; n++) {
    const reply = pause(socket, waiting, 60000, 0)
    assert.equal(socket.listenerCount("close"), 1)
    for (const wake of [...waiting]) {
      wake()
      wake()
    }
    await reply
  }
  // Hanging up ends the wait too.
  const last = pause(socket, waiting, 60000)
  socket.emit("close")
  await last
  assert.equal(socket.listenerCount("close"), 0)
  assert.equal(waiting.size, 0)
  assert.ok(timers() <= before)
})

test("a damaged line hides one message, never the video", async (t) => {
  const { library, id, dir } = await cut(t, stage(), {})
  const line = (text) => JSON.stringify({ text, assets: [], role: "user" })
  const path = join(dir, "conversation.jsonl")
  const damaged = [line("One"), '{"text":"Tw', line("Three")].join("\n") + "\n"
  await fs.writeFile(path, damaged)
  const opened = await new Projects(library.root).open()
  const { video } = opened.records.get(id)
  assert.deepEqual(
    video.messages.map((m) => m.text),
    ["One", "Three"]
  )
  assert.deepEqual(video.damaged, { line: 2, count: 1 })
  assert.equal(opened.warnings.length, 1)
  // Nothing is added on top of it, and the file stays as it was.
  await assert.rejects(
    opened.save({ ...video, messages: [...video.messages, video.messages[0]] }),
    /Recover this conversation/
  )
  assert.equal(await fs.readFile(path, "utf8"), damaged)
  await opened.recover(id)
  const again = await new Projects(library.root).open()
  assert.equal(again.warnings.length, 0)
  assert.equal(again.records.get(id).video.damaged, undefined)
  assert.equal(again.records.get(id).video.messages.length, 2)
  const [kept] = await fs.readdir(join(dir, "Threads"))
  assert.equal(await fs.readFile(join(dir, "Threads", kept), "utf8"), damaged)
})

test("a long thread sends what matters now and lists the rest", () => {
  const { attachments } = require("./attachments.cjs")
  const file = (n, more) => ({
    id: String(n),
    name: `Clip ${n}.mp4`,
    media: String(n).padStart(64, "0") + ".mp4",
    mime: "video/mp4",
    note: "",
    ...more,
  })
  const style = {
    name: "Paper",
    style: true,
    instructions: "Cut paper. ".repeat(200),
  }
  const messages = [
    { text: "Start", assets: [style] },
    ...Array.from({ length: 30 }, (_, n) => ({
      text: "Next",
      assets: [file(n), style],
    })),
    { text: "Use Clip 3.mp4 again", assets: [file(99)] },
  ]
  const { all, files, rest } = attachments(messages)
  assert.equal(all.length, 62)
  assert.deepEqual(
    files.map((a) => a.name),
    [
      "Clip 3.mp4",
      ...Array.from({ length: 7 }, (_, n) => `Clip ${n + 23}.mp4`),
      "Paper",
      "Clip 99.mp4",
    ]
  )
  assert.equal(files.length + rest.length, 32)
  assert.ok(JSON.stringify({ files, rest }).length < 12000)
})
