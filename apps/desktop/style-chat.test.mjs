import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

const require = createRequire(import.meta.url)
const {
  applyChanges,
  createStyleChat,
  nextDraft,
  readReply,
  visible,
} = require("./style-chat.cjs")
const {
  choose,
  readFile,
  readRepository,
  repository,
  sourceOf,
} = require("./style-references.cjs")

const agent = { provider: "claude", model: "", effort: "" }
const png = readFileSync(new URL("./public/Palette.png", import.meta.url))
const movie = join(import.meta.dirname, "public/Orbit.mp4")
const place = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "style-chat-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const reply = (data, said = "Done.") =>
  said + "\n=== STYLE ===\n" + JSON.stringify(data)
const first = {
  name: "Amber Paper",
  summary: "Warm paper",
  colors: ["#1b1a2e", "#FFC53D", "red", "#1b1a2e"],
  detail: "Cut paper.",
  replies: ["Slower"],
}
// Answers each request with the next of these.
function talk(t, answers, options = {}) {
  const root = join(place(t), "chat")
  const prompts = []
  const chat = createStyleChat({
    root,
    launch(request) {
      prompts.push(JSON.parse(request.prompt.split("\n")[1]))
      const next = answers.shift()
      let settle
      const result = new Promise((resolve) => (settle = resolve))
      if (typeof next === "function") next(request, settle)
      else if (next) settle(next.error ? next : { text: next })
      return { result, stop: () => settle({ error: "Stopped" }) }
    },
    ...options,
  })
  const settled = async () => {
    for (let i = 0; i < 400 && chat.busy(); i++)
      await new Promise((r) => setTimeout(r, 25))
    assert(!chat.busy())
    return chat.actions.open()
  }
  return { chat, prompts, root, settled }
}

test("tells links apart", () => {
  assert.equal(sourceOf("https://github.com/a/b"), "github")
  assert.equal(sourceOf("https://www.youtube.com/watch?v=1"), "video")
  assert.equal(sourceOf("https://youtu.be/1"), "video")
  assert.equal(sourceOf("https://example.com/clip.mp4"), "video")
  assert.equal(sourceOf("https://github.com/topics/motion"), "page")
  assert.equal(sourceOf("https://notgithub.com/a/b"), "page")
  assert.deepEqual(repository("https://github.com/a/b.git"), {
    owner: "a",
    name: "b",
    branch: undefined,
    path: "",
  })
  assert.equal(
    repository("https://github.com/a/b/tree/main/src/ui").path,
    "src/ui"
  )
  assert.equal(repository("https://github.com/a"), undefined)
})

test("chooses the files that say something about the look", () => {
  const file = (path, size = 100) => ({ path, size })
  const chosen = choose([
    file("README.md"),
    file("package-lock.json"),
    file("src/server.ts"),
    file("src/theme/tokens.css"),
    file("node_modules/x/theme.css"),
    file("docs/preview.png"),
    file("favicon.png"),
    file("huge/theme.json", 900000),
  ])
  assert.deepEqual(
    chosen.texts.map((f) => f.path),
    ["README.md", "src/theme/tokens.css"]
  )
  assert.deepEqual(
    chosen.pictures.map((f) => f.path),
    ["docs/preview.png"]
  )
  // An animation library says it in its moves, not in its website.
  assert.deepEqual(
    choose([
      file("docs/style.css"),
      file("source/entrances/bounceIn.css"),
      file("animate.css"),
      file("source/index.js"),
    ]).texts.map((f) => f.path),
    ["animate.css", "source/entrances/bounceIn.css"]
  )
})

test("hides the draft while a reply is being written", () => {
  assert.equal(visible("Here it is.\n=== STY"), "Here it is.")
  assert.equal(visible('Here it is.\n=== STYLE ===\n{"name"'), "Here it is.")
  assert.equal(visible("Plain"), "Plain")
  assert.deepEqual(readReply("Only words"), { said: "Only words" })
  assert(readReply("Words\n=== STYLE ===\n{oops").damaged)
  assert.equal(
    readReply('W\n=== STYLE ===\n```json\n{"name":"A"}\n```').data.name,
    "A"
  )
})

test("a draft only takes what it can use", () => {
  const draft = nextDraft(
    undefined,
    { ...first, pictures: ["/etc/passwd", "a/b.jpg"] },
    ["a/b.jpg"]
  )
  assert.deepEqual(draft.colors, ["#1b1a2e", "#FFC53D"])
  assert.deepEqual(draft.pictures, ["a/b.jpg"])
  assert.equal(draft.cover, "a/b.jpg")
  assert.equal(nextDraft(undefined, { name: "A" }, []), undefined)
  // A preview the user chose stays.
  const kept = nextDraft({ ...draft, cover: "none", chosen: true }, first, [])
  assert.equal(kept.cover, "none")
})

test("reads a repository", async (t) => {
  const asked = []
  let limited = false
  const server = createServer((request, response) => {
    asked.push(request.url)
    if (limited) return response.writeHead(403).end()
    const answers = {
      "/repos/a/b": JSON.stringify({
        default_branch: "main",
        description: "Paper things",
        license: { spdx_id: "MIT" },
      }),
      "/repos/a/b/git/trees/main?recursive=1": JSON.stringify({
        tree: [
          { type: "blob", path: "README.md", size: 9 },
          { type: "blob", path: "docs/preview one.png", size: png.length },
          { type: "blob", path: "docs/demo.png", size: 5 },
        ],
      }),
      "/a/b/main/README.md": "# Paper",
      "/a/b/main/docs/preview%20one.png": png,
    }
    const found = answers[request.url]
    response.writeHead(found ? 200 : 404).end(found)
  }).listen(0, "127.0.0.1")
  await new Promise((r) => server.once("listening", r))
  t.after(() => server.close())
  const here = "http://127.0.0.1:" + server.address().port
  const dir = place(t)
  const options = { api: here, raw: here }
  const found = await readRepository(
    "https://github.com/a/b",
    dir,
    undefined,
    options
  )
  assert.equal(found.name, "a/b")
  assert.match(found.brief, /Paper things/)
  assert.match(found.brief, /MIT/)
  // The picture that is missing is left out, and the rest is used.
  assert.equal(found.pictures.length, 1)
  assert.equal(readFileSync(join(dir, "text-1.md.txt"), "utf8"), "# Paper")
  limited = true
  await assert.rejects(
    readRepository("https://github.com/a/b", dir, undefined, options),
    /limiting/
  )
})

test("looks at a video and at a folder", async (t) => {
  const dir = place(t)
  const folder = join(dir, "x.folder")
  mkdirSync(folder)
  writeFileSync(join(folder, "one.png"), png)
  writeFileSync(join(folder, "notes.md"), "notes")
  execFileSync("cp", [movie, join(dir, "clip.mp4")])
  const video = await readFile("clip.mp4", "clip.mp4", dir)
  assert.equal(video.pictures.length, 9)
  assert.equal(video.look.length, 4)
  for (const name of [...video.pictures, ...video.look])
    assert(existsSync(join(dir, name)), name)
  const all = await readFile("x.folder", "Brand", dir)
  assert.deepEqual(all.pictures, ["x.folder/one.png"])
  assert.match(all.brief, /notes\.md/)
})

test("drafts, revises and keeps edits made by hand", async (t) => {
  const { chat, prompts, settled } = talk(t, [
    reply(first),
    reply({ ...first, name: undefined, detail: "Slower paper." }),
    "Nothing to change.",
  ])
  await assert.rejects(chat.send({ text: " ", agent }), /Describe/)
  await assert.rejects(chat.send({ text: "Hi", agent: {} }), /agent/)
  await chat.send({ text: "Paper", agent })
  await assert.rejects(chat.send({ text: "Again", agent }), /Wait/)
  let state = await settled()
  assert.equal(state.draft.name, "Amber Paper")
  assert.deepEqual(state.replies, ["Slower"])
  await chat.actions.edit({ name: "Ochre", cover: "/etc/passwd" })
  state = await chat.actions.open()
  assert.equal(state.draft.cover, "none")
  await chat.send({ text: "Slower", agent })
  state = await settled()
  assert.equal(prompts[1].draft.name, "Ochre")
  assert.equal(state.draft.name, "Ochre")
  assert.equal(state.draft.detail, "Slower paper.")
  const { version } = state.draft
  await chat.send({ text: "Thanks", agent })
  state = await settled()
  assert.equal(state.draft.version, version)
  assert.equal(state.messages.at(-1).changed, false)
})

test("carries files into the style and cleans up", async (t) => {
  const { chat, root, settled } = talk(t, [
    (request, settle) => {
      const { references } = JSON.parse(request.prompt.split("\n")[1])
      settle({
        text: reply({ ...first, pictures: references[0].pictures }),
      })
    },
  ])
  const from = place(t)
  writeFileSync(join(from, "look.png"), png)
  await chat.send(
    {
      text: "Like this",
      agent,
      files: [{ id: "f", name: "look.png", mime: "image/png" }],
    },
    { f: { path: join(from, "look.png") } }
  )
  const state = await settled()
  const [reference] = state.references
  assert.equal(reference.status, "ready")
  assert.equal(state.draft.cover, reference.picture)
  assert(await chat.picture(reference.picture))
  assert.equal(await chat.picture("chat.json"), undefined)
  assert.equal(await chat.picture("../../etc/passwd"), undefined)
  const { input, sources } = await chat.parts()
  // The file is its own cover, so it is there once.
  assert.equal(input.assets.length, 1)
  assert.equal(input.cover, input.assets[0].id)
  assert(existsSync(sources[input.cover].path))
  await chat.actions.removeReference(reference.id)
  assert.equal((await chat.actions.open()).draft.cover, "none")
  await chat.actions.reset()
  assert.deepEqual(readdirSync(root), [])
})

test("updates a saved style only when that is chosen and written", async (t) => {
  const old = {
    id: "old",
    name: "Ink-Toon",
    displayName: "Ink Toon",
    summary: "Ink",
    detail: "Old rules.",
    version: "1",
    cover: "a.png",
  }
  const long = { ...old, id: "long", detail: "x".repeat(37000) }
  const near = { ...first, similar: { id: "old", why: "Both are ink." } }
  const { chat, prompts, settled } = talk(
    t,
    [
      reply({ ...first, similar: { id: "nobody", why: "?" } }),
      reply(near),
      { error: "Sign in first" },
      "I would change a lot.",
      reply({ name: "Else", changes: [{ old: "Missing", new: "x" }] }),
      reply({
        name: "Else",
        changes: [{ old: "rules.", new: "rules.\nNew rule." }],
      }),
      reply(near),
    ],
    { saved: async () => [old, long] }
  )
  await chat.send({ text: "Ink", agent })
  let state = await settled()
  // Only a style that is really there counts.
  assert.equal(state.similar, undefined)
  assert.deepEqual(
    prompts[0].library.map((s) => s.name),
    ["Ink Toon", "Ink Toon"]
  )
  assert.ok(prompts[0].library[1].starts.length <= 700)
  await chat.send({ text: "More", agent })
  state = await settled()
  assert.equal(state.similar.name, "Ink Toon")
  await assert.rejects(chat.actions.update(agent, "gone"), /no longer/)
  await assert.rejects(chat.actions.update(agent, "long"), /too long/)
  await chat.actions.update(agent, "old")
  state = await settled()
  assert.equal(prompts[2].updating.detail, "Old rules.")
  assert.equal(prompts[2].library, undefined)
  // It failed, so the new draft must not replace the old style.
  assert.equal(state.target.ready, false)
  await assert.rejects(chat.parts(), /isn’t written yet/)
  await chat.actions.retry(agent)
  state = await settled()
  assert.match(state.problem, /incomplete/)
  assert.equal(state.target.ready, false)
  await chat.actions.retry(agent)
  state = await settled()
  assert.match(state.problem, /didn’t fit/)
  await chat.actions.retry(agent)
  state = await settled()
  assert.equal(state.target.ready, true)
  assert.equal(state.draft.name, "Ink Toon")
  assert.equal(state.draft.detail, "Old rules.\nNew rule.")
  assert.equal(state.draft.cover, "keep")
  // A passage that is there twice could be the wrong one.
  assert.equal(applyChanges("a a", [{ old: "a", new: "b" }]), undefined)
  const { target, input } = await chat.parts()
  assert.equal(target.version, "1")
  assert.equal(target.handle, "Ink-Toon")
  assert.equal(input.cover, "keep")
  await chat.actions.edit({ name: "Mine" })
  assert.equal((await chat.actions.open()).draft.name, "Ink Toon")
  // Back to a new style, which isn't compared with that one again.
  await chat.actions.separate()
  state = await chat.actions.open()
  assert.equal(state.draft.name, "Amber Paper")
  assert.equal(state.target, undefined)
  await chat.send({ text: "Again", agent })
  state = await settled()
  assert.equal(state.similar, undefined)
  assert.deepEqual(
    prompts.at(-1).library.map((s) => s.id),
    ["long"]
  )
})

test("stops, fails and goes on", async (t) => {
  const { chat, root, prompts, settled } = talk(
    t,
    [
      () => {},
      { error: "Sign in first" },
      "Words\n=== STYLE ===\n{broken",
      reply(first),
    ],
    { reading: { api: "http://127.0.0.1:9", raw: "http://127.0.0.1:9" } }
  )
  await chat.send({ text: "Paper", links: ["https://github.com/a/b"], agent })
  for (let i = 0; i < 100 && !prompts.length; i++)
    await new Promise((r) => setTimeout(r, 20))
  // An address that can't be opened is told to the agent, not hidden.
  assert(prompts[0].references[0].problem)
  chat.actions.stop()
  let state = await settled()
  assert.equal(state.problem, "Stopped.")
  await chat.actions.retry(agent)
  state = await settled()
  assert.equal(state.problem, "Sign in first")
  await chat.actions.retry(agent)
  state = await settled()
  assert.match(state.problem, /incomplete/)
  assert.equal(state.messages.length, 1)
  await chat.actions.retry(agent)
  state = await settled()
  assert.equal(state.problem, undefined)
  assert.equal(state.messages.length, 2)
  // The conversation is still there after a restart.
  const again = createStyleChat({ root })
  assert.equal((await again.actions.open()).draft.name, "Amber Paper")
})
