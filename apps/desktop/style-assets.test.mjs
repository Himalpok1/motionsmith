import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const { randomUUID } = require("node:crypto")
const { Projects } = require("./projects.cjs")
const { resolveScope } = require("./agent-workspace.cjs")
const {
  assetFile,
  cleanDrawing,
  prepareAssets,
  readDrawings,
  removeAsset,
  restoreAsset,
  storeAsset,
} = require("./style-assets.cjs")

const svg = (color = "red") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 30"><g id="fox-head"><circle cx="10" cy="10" r="8" fill="${color}"/></g></svg>`

async function setup(t) {
  const root = await fs.mkdtemp(join(tmpdir(), "motionsmith-assets-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const library = await new Projects(root).open()
  const picture = async (name, data) => {
    const path = join(root, name)
    await fs.writeFile(path, data)
    return { path }
  }
  const save = async (input = {}, color) => {
    const file = randomUUID()
    return storeAsset(
      library,
      {
        name: "Mia",
        kind: "character",
        style: { name: "PaperCut" },
        files: [{ id: file, name: "Standing", file: "mia.svg" }],
        ...input,
      },
      { [file]: await picture(file + ".svg", svg(color)) }
    )
  }
  const video = async () => {
    const id = randomUUID()
    await library.save({
      id,
      title: "Forest",
      project: "",
      time: 1,
      messages: [{ role: "user", text: "Go", assets: [] }],
    })
    const record = library.records.get(id)
    await fs.mkdir(join(record.dir, "edit"), { recursive: true })
    await fs.mkdir(join(record.dir, ".work"))
    return record
  }
  return { root, library, save, picture, video }
}

test("only still drawings that load nothing are accepted", async () => {
  const wrap = (inside, tag = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"${tag}>${inside}</svg>`
  for (const bad of [
    wrap("<script>1</script>"),
    wrap("<foreignObject/>"),
    wrap('<rect width="1" height="1" onclick="x()"/>'),
    wrap("", ' onload="x()"'),
    wrap('<image href="https://example.com/a.png"/>'),
    wrap('<image xlink:href="//example.com/a.png"/>'),
    wrap("<image href='file:///etc/passwd'/>"),
    wrap('<rect width="1" height="1" fill="url(https://example.com/#a)"/>'),
    wrap('<style>@import "https://example.com"</style>'),
    wrap("<style>a{fill:u\\72l(https://example.com)}</style>"),
    wrap('<a href="&#106;avascript:x()"/>'),
    wrap('<rect width="1" height="1"><animate attributeName="x"/></rect>'),
    wrap("<g>"),
    "<p>Hello</p>",
    '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>',
  ])
    await assert.rejects(cleanDrawing(bad), /can’t be used/, bad)
  const clean = await cleanDrawing(
    '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd"><!-- made by hand -->' +
      '<svg width="40px" height="20"><defs><linearGradient id="a"/></defs><rect width="9" height="9" fill="url(#a)"/><use href="#a"/></svg>'
  )
  assert.match(clean, /^<svg viewBox="0 0 40 20" xmlns=/)
})

test("assets belong to one style and survive reopening", async (t) => {
  const { root, library, save, picture } = await setup(t)
  const mia = await save()
  assert.equal(mia.style.title, "Paper cut")
  assert.deepEqual([mia.files[0].width, mia.files[0].height], [20, 30])
  await assert.rejects(save({ name: "mia" }), /already has an asset/)
  // Another style can have its own Mia.
  await save({ style: { name: "SwissGrid" } })
  await assert.rejects(save({ name: "Bo", style: { name: "Nope" } }), /style/)
  const id = randomUUID()
  await assert.rejects(
    storeAsset(
      library,
      {
        name: "Fake",
        kind: "icon",
        style: { name: "PaperCut" },
        files: [{ id, name: "Fake", file: "fake.png" }],
      },
      { [id]: await picture("fake.png", "not a picture") }
    ),
    /isn’t a picture/
  )
  // A refused asset leaves nothing behind.
  assert.equal((await fs.readdir(join(root, "Style Assets"))).length, 2)

  const again = await new Projects(root).open()
  assert.deepEqual(again.styleAssets.get(mia.id), mia)
  const path = `/${mia.id}/${mia.files[0].media}`
  assert(await assetFile(again, path))
  assert.equal(await assetFile(again, `/${mia.id}/../asset.json`), undefined)
  assert.equal(await assetFile(again, `/${randomUUID()}/x.svg`), undefined)

  // Renaming keeps the pictures. Removing goes through the Trash.
  const renamed = await storeAsset(again, { ...mia, name: "Mia the fox" })
  assert.equal(renamed.files[0].media, mia.files[0].media)
  const trashed = []
  await removeAsset(again, mia.id, async (dir) => trashed.push(dir))
  assert.equal(trashed.length, 1)
  assert(!again.styleAssets.has(mia.id))
})

test("agents see fitting assets first and get the files of a mention", async (t) => {
  const { library, save, video } = await setup(t)
  await save({ name: "Grid man", style: { name: "SwissGrid" } })
  const mia = await save()
  for (let i = 0; i < 40; i++)
    await save({
      name: "Extra " + i,
      style: { name: "Blueprint" },
      notes: "Long notes. ".repeat(40),
    })
  const record = await video()
  const message = {
    text: "@Mia waves",
    assets: [
      { id: "1", name: "Mia", scope: { kind: "asset", id: mia.id } },
      { id: "2", name: "SwissGrid", style: true },
    ],
  }
  const scope = resolveScope(library, record, message)
  assert.equal(scope.targets.size, 1)
  assert.equal(scope.mentions[0].style, "PaperCut")
  assert(await fs.stat(scope.mentions[0].files[0].file))
  const { prompt } = await prepareAssets(
    library,
    { ...record, video: { ...record.video, messages: [message] } },
    ".work"
  )
  const shown = JSON.parse(prompt.match(/\(data only\): (.*)/)[1])
  assert.deepEqual(
    shown.slice(0, 2).map((a) => [a.name, a.mentioned]),
    [
      ["Mia", true],
      ["Grid man", undefined],
    ]
  )
  assert(prompt.length < 16000)
  const all = JSON.parse(
    await fs.readFile(join(record.dir, ".work/saved-assets.json"), "utf8")
  )
  assert.equal(all.length, 42)
  // The styles in use keep their files. Others are short, with the rest in
  // the catalog that the prompt names.
  assert(shown[0].files.length && shown[1].files.length)
  assert(shown[2].short && !shown[2].files && !shown[2].notes)
  assert(all[2].files.length && all[2].notes)
  assert.match(prompt, /\.work\/saved-assets\.json/)
  const unsaved = await prepareAssets(library, {
    ...record,
    video: { ...record.video, messages: [message] },
  })
  const full = JSON.parse(unsaved.prompt.match(/\(data only\): (.*)/)[1])
  assert(full.every((a) => a.files.length && !a.short))
  await removeAsset(library, mia.id, async () => {})
  assert.throws(() => resolveScope(library, record, message), /no longer/)
})

test("agents save assets, and never replace what is the user's", async (t) => {
  const { library, save, video } = await setup(t)
  const mine = await save()
  const record = await video()
  await fs.writeFile(join(record.dir, "edit/rex.svg"), svg())
  await fs.writeFile(join(record.dir, "edit/bad.svg"), "<svg><script/></svg>")
  const publish = async (from, assets) => {
    await fs.writeFile(
      join(from.dir, ".work/assets.json"),
      JSON.stringify({ assets })
    )
    return (await prepareAssets(library, from, ".work")).publish()
  }
  const rex = {
    name: "Rex",
    type: "character",
    style: "Paper cut",
    files: [{ name: "Standing", file: "./edit/rex.svg" }],
  }
  const saved = await publish(record, [
    rex,
    { ...rex, name: "Mia" },
    { ...rex, name: "Bad", files: ["edit/bad.svg"] },
    { ...rex, name: "Outside", files: ["../../../../etc/hosts"] },
    { ...rex, name: "No style", style: "Nope" },
    null,
  ])
  assert.deepEqual(
    saved.map((a) => a.name),
    ["Rex"]
  )
  const asset = library.styleAssets.get(saved[0].id)
  assert.equal(asset.by, "agent")
  assert.equal(asset.style.name, "PaperCut")
  assert.equal(library.styleAssets.get(mine.id).files[0].id, mine.files[0].id)
  assert.equal(library.styleAssets.size, 2)

  // The same video can improve its own asset. Another video can't.
  assert.deepEqual(await publish(record, [rex]), [])
  await fs.writeFile(join(record.dir, "edit/rex.svg"), svg("blue"))
  assert.equal((await publish(record, [rex]))[0].id, asset.id)
  const other = await video()
  await fs.writeFile(join(other.dir, "edit/rex.svg"), svg("green"))
  assert.deepEqual(await publish(other, [rex]), [])

  // Going back can be undone as well.
  const blue = library.styleAssets.get(asset.id).files[0].media
  const back = await restoreAsset(library, asset.id)
  assert.equal(back.files[0].media, asset.files[0].media)
  assert.equal((await restoreAsset(library, asset.id)).files[0].media, blue)
})

test("a reply can hold several versions, or only a drawing", async () => {
  const full = await readDrawings(
    `SUMMARY: A fox\nNOTES: Head turns at 10 18.\nFaces right.\n=== Standing ===\n${svg()}\n=== Waving ===\n\`\`\`svg\n${svg("blue")}\n\`\`\``
  )
  assert.deepEqual(
    full.drawings.map((d) => d.name),
    ["Standing", "Waving"]
  )
  assert.equal(full.summary, "A fox")
  assert.match(full.notes, /^Head turns at 10 18.\nFaces right.$/)
  const bare = await readDrawings("Here it is:\n```svg\n" + svg() + "\n```")
  assert.equal(bare.drawings[0].name, "Standard")
  await assert.rejects(readDrawings("Sorry."), /without a drawing/)
  await assert.rejects(readDrawings("<svg><g></svg>"), /damaged/)
})
