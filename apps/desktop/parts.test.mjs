import assert from "node:assert/strict"
import test from "node:test"
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const parts = require("./parts.cjs")
const shots = require("./shots.cjs")
const { partRange, command: review } = require("./review.cjs")
const { inputs } = require("./inputs.cjs")

const looks = ["", "", "", "Blueprint", "Blueprint", "", "", "", ""]
function plan(count = 9, each = 8) {
  const scenes = Array.from({ length: count }, (_, i) => ({
    id: "s" + (i + 1),
    start: i * each,
    duration: each,
    say: `Line ${i + 1}`,
    show: `Picture ${i + 1}`,
    look: looks[i] || "SwissGrid",
    run: [
      ...(i === 0 ? ["looks show SwissGrid"] : []),
      ...(i === 3 ? ["looks show Blueprint"] : []),
      ...(i === 1
        ? ['shots add TitleSlam --at 8 --for 8 --text "…" (Words)']
        : []),
    ],
    voice: {
      src: `edit/voice/s${i + 1}.wav`,
      start: i * each + 0.3,
      duration: 2,
    },
    words: [["Line", i * each + 0.3, i * each + 0.6]],
  }))
  const voiceover = {
    width: 1920,
    height: 1080,
    duration: count * each,
    wordTimes: "exact",
    scenes,
    audio: scenes.map(
      (s) =>
        `<audio id="voice-${s.id}" src="${s.voice.src}" data-start="${s.voice.start}" data-duration="2" data-track-index="20" data-volume="1"></audio>`
    ),
  }
  return { board: { title: "Test", look: "SwissGrid", scenes }, voiceover }
}
async function video(t, given = plan()) {
  const dir = await mkdtemp(join(tmpdir(), "parts-"))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(join(dir, "edit/voice"), { recursive: true })
  await mkdir(join(dir, "assets"))
  await writeFile(join(dir, "edit/shared.md"), "Accent #e63322")
  await writeFile(join(dir, "edit/shared.svg"), "<svg/>")
  for (const s of given.voiceover.scenes)
    await writeFile(join(dir, s.voice.src), "sound")
  return { dir, given, made: await parts.split(dir, given) }
}
// Fill a part the way an agent would.
async function fill(part, given, { css = "", inside = "", script = "" } = {}) {
  const file = join(part.dir, "index.html")
  const { n } = part
  const clips = given.voiceover.scenes
    .filter((s) => part.scenes.includes(s.id))
    .map(
      (s) =>
        `<section class="clip" id="p${n}-${s.id}" data-start="${s.start}" data-duration="${s.duration}" data-track-index="0"><p class="label">${s.say}</p></section>\n`
    )
    .join("")
  const html = (await readFile(file, "utf8"))
    .replace(/(\n {4}<\/div>)/, () => "\n" + clips + inside + "\n    </div>")
    .replace("</head>", `<style>${css}</style></head>`)
    .replace("window.__timelines", script + "\nwindow.__timelines")
  await writeFile(file, html)
}
const change = async (part, edit) => {
  const file = join(part.dir, "index.html")
  const html = await readFile(file, "utf8")
  const next = edit(html)
  assert.notEqual(next, html)
  await writeFile(file, next)
  return () => writeFile(file, html)
}

test("scenes are divided evenly, and where the look changes", () => {
  const { group } = parts
  assert.deepEqual(group(plan(5, 20).voiceover.scenes), [])
  assert.deepEqual(group(plan(6, 5).voiceover.scenes), [])
  assert.deepEqual(group(plan(9, 8).voiceover.scenes), [
    [0, 3],
    [3, 6],
    [6, 9],
  ])
  for (const [count, each] of [
    [6, 7],
    [9, 12],
    [60, 5],
  ]) {
    const made = group(plan(count, each).voiceover.scenes)
    assert.ok(made.length >= 2 && made.length <= 4)
    assert.equal(made[0][0], 0)
    assert.equal(made.at(-1)[1], count)
    made.slice(1).forEach(([from], i) => assert.equal(from, made[i][1]))
  }
})

test("a short video isn't divided, and a missing recording is explained", async (t) => {
  const { dir, made } = await video(t, plan(4, 5))
  assert.deepEqual(made.parts, [])
  assert.match(made.text, /^Build this one yourself/)
  assert.ok(!existsSync(join(dir, "edit/parts")))
  await assert.rejects(parts.split(dir), /storyboard is approved/)
  await writeFile(
    join(dir, "edit/storyboard.json"),
    JSON.stringify({ scenes: [{ id: "a", show: "x", seconds: 3 }] })
  )
  await assert.rejects(parts.split(dir), /voice make/)
  assert.match((await parts.join(dir)).text, /isn't divided/)
  assert.match((await parts.done(dir)).text, /isn't the folder of a part/)
})

test("a local model divides only longer videos", async (t) => {
  const { dir, made } = await video(t, plan(4, 5))
  assert.deepEqual(made.parts, [])
  const medium = plan(9, 8)
  const long = plan(12, 8)
  for (const s of long.voiceover.scenes)
    await writeFile(join(dir, s.voice.src), "sound")
  const alone = await parts.split(dir, { ...medium, shortest: 90 })
  assert.deepEqual(alone.parts, [])
  assert.match(alone.text, /^Build this one yourself/)
  assert.ok(!existsSync(join(dir, "edit/parts")))
  assert.ok((await parts.split(dir, { ...long, shortest: 90 })).parts.length)
  // Work that another agent started is kept, whatever the length.
  assert.ok((await parts.split(dir, { ...medium, shortest: 90 })).parts.length)
})

test("each part is a complete video folder with its own brief", async (t) => {
  const outside = await mkdtemp(join(tmpdir(), "parts-asset-"))
  t.after(() => rm(outside, { recursive: true, force: true }))
  await writeFile(join(outside, "photo.jpg"), "photo")
  const { dir, given } = await video(t)
  await symlink(join(outside, "photo.jpg"), join(dir, "assets/photo.jpg"))
  const { parts: made, text } = await parts.split(dir, given)
  assert.deepEqual(
    made.map((p) => [p.n, p.label, p.from, p.to]),
    [
      [1, "Scenes 1–3", 0, 24],
      [2, "Scenes 4–6", 24, 48],
      [3, "Scenes 7–9", 48, 72],
    ]
  )
  for (const part of made) {
    assert.ok(text.includes(part.label + "\n") && text.includes(part.task))
    assert.ok(part.task.includes(part.dir))
  }
  const [one, two] = made
  assert.equal(
    await readFile(join(two.dir, "assets/photo.jpg"), "utf8"),
    "photo"
  )
  assert.ok(existsSync(join(two.dir, "edit/shared.svg")))
  assert.ok(!existsSync(join(two.dir, "edit/parts")))
  assert.deepEqual(await partRange(two.dir), { from: 24, to: 48 })
  assert.equal(await partRange(dir), null)
  const html = await readFile(join(two.dir, "index.html"), "utf8")
  assert.match(html, /data-duration="72"\s+data-part="2"/)
  assert.ok(html.includes(given.voiceover.audio[3]))
  assert.ok(!html.includes(given.voiceover.audio[0]))
  const brief = await readFile(join(two.dir, "brief.md"), "utf8")
  assert.match(brief, /looks show Blueprint/)
  // The main look was first shown in another part.
  assert.match(brief, /looks show SwissGrid/)
  assert.match(brief, /Accent #e63322/)
  assert.match(
    await readFile(join(one.dir, "brief.md"), "utf8"),
    /shots add TitleSlam --id p1-s2-title-slam --at 8/
  )
  const asked = []
  await review([two.dir], async (args) => {
    asked.push(args)
    return { stdout: "", stderr: "" }
  })
  assert.ok(asked.every((args) => args.join(" ").includes("--range 24,47.96")))
})

test("shots in a part get ids and times of that part", async (t) => {
  const { made } = await video(t)
  const [, two] = made.parts
  const auto = await shots.add(two.dir, { name: "TitleSlam", text: "A|B" })
  assert.equal(auto.id, "p2-title-slam-1")
  assert.match(auto.text, /from 24s/)
  const named = { name: "TitleSlam", text: "A|B", at: 30, id: "big" }
  assert.equal((await shots.add(two.dir, named)).id, "p2-big")
  assert.equal((await shots.add(two.dir, named)).id, "p2-big")
  assert.match(
    (await shots.add(two.dir, { name: "TitleSlam", text: "A", at: 60 })).text,
    /only from 24s to 48s/
  )
  assert.match(await shots.remove(two.dir, "big"), /p2-big/)
})

test("parts that finish together are all joined", async (t) => {
  const { dir, given, made } = await video(t)
  // Left behind by a program that is gone.
  await writeFile(join(dir, "edit/parts/lock"), JSON.stringify({ pid: 999999 }))
  for (const part of made.parts) {
    await writeFile(join(part.dir, `edit/part-${part.n}/own.svg`), "<svg/>")
    await fill(part, given, {
      css: `#root{color:#00${part.n}}.clip{background:#fff}.label::after{content:"${part.n}"}@keyframes in{from{opacity:0}}.label{animation:in 1s}`,
      inside: `<div class="clip" id="p${part.n}-wipe" data-start="${Math.max(0, part.from - 0.5)}" data-duration="1" data-track-index="0"><img src="edit/part-${part.n}/own.svg"></div>`,
      script: 'tl.add(".label", { x: 10 }, 0)',
    })
  }
  const results = await Promise.all(made.parts.map((p) => parts.done(p.dir)))
  for (const result of results) assert.ok(result.ok, result.text)
  const html = await readFile(join(dir, "index.html"), "utf8")
  for (const tag of given.voiceover.audio)
    assert.equal(html.split(tag).length, 2)
  for (const { n } of made.parts) {
    assert.ok(html.includes(`@scope ([data-in-part="${n}"])`))
    assert.ok(html.includes(`@keyframes p${n}-in`))
    assert.ok(html.includes(`animation:p${n}-in 1s`))
    assert.ok(html.includes(`motion.part(${n}, `))
    assert.ok(existsSync(join(dir, `edit/part-${n}/own.svg`)))
  }
  assert.match(html, /:where\(:scope\)\{color:#002\}/)
  assert.match(html, /\.label:where\(:scope, \*\)::after/)
  assert.equal(html.split("edit/lib/motion.js").length, 2)
  assert.ok(!/data-part-from/.test(html))
  // Clips of two parts that meet at a cut are on different rows.
  const row = (id) =>
    html.match(new RegExp(`id="${id}"[^>]*data-track-index="(\\d+)"`))[1]
  assert.notEqual(row("p2-wipe"), row("p1-s3"))
  assert.deepEqual(
    (await readdir(join(dir, "edit/parts"))).filter((f) =>
      f.startsWith("lock")
    ),
    []
  )
  // The folders of the parts are never seen as files of the video.
  const { files } = await inputs(dir, html + '<script>"edit/"</script>')
  assert.ok(!files.some((f) => f.startsWith("edit/parts")))
  assert.ok((await parts.join(dir)).ok)
  // Someone fixes the joined video. Only --replace throws that away.
  await writeFile(join(dir, "index.html"), html + "<!-- fixed -->")
  assert.match((await parts.join(dir)).text, /--replace/)
  const again = await parts.done(made.parts[0].dir)
  assert.ok(again.ok && /isn't in index.html yet/.test(again.text))
  assert.match(await readFile(join(dir, "index.html"), "utf8"), /fixed/)
  assert.ok((await parts.join(dir, { replace: true })).ok)
  assert.doesNotMatch(await readFile(join(dir, "index.html"), "utf8"), /fixed/)
})

test("done names every mistake and joins nothing", async (t) => {
  const { dir, given, made } = await video(t)
  const [one, two] = made.parts
  const empty = await parts.done(one.dir)
  assert.equal(empty.ok, false)
  assert.equal(empty.problems.length, 3)
  assert.match(empty.problems[0], /id="p1-s1" data-start="0"/)
  assert.ok(!existsSync(join(dir, "index.html")))
  await fill(two, given)
  for (const [edit, message] of [
    [(h) => h.replace('id="p2-s4"', 'id="s4"'), /must start with p2-: "s4"/],
    [(h) => h.replace('id="p2-s5"', 'id="p2-s4"'), /more than once: "p2-s4"/],
    [(h) => h.replace('id="voice-s4"', 'id="voice-x"'), /voice-s4 is missing/],
    [
      (h) => h.replace('data-start="24.3"', 'data-start="25"'),
      /voice-s4 was changed/,
    ],
    [
      (h) =>
        h.replace(
          'data-start="40" data-duration="8"',
          'data-start="40" data-duration="9"'
        ),
      /ends at 49s, after your part/,
    ],
    [
      (h) =>
        h.replace(
          'data-start="24" data-duration="8"',
          'data-start="4" data-duration="8"'
        ),
      /before your part/,
    ],
    [
      (h) =>
        h.replace(
          'data-start="32" data-duration="8"',
          'data-start="32" data-duration="5"'
        ),
      /nothing is on screen from 37s/,
    ],
    [
      (h) =>
        h.replace('<p class="label">Line 4</p>', '<img src="edit/no.png">'),
      /edit\/no\.png/,
    ],
    [
      (h) => h.replace("</style>", ".a{background:url(edit/gone.png)}</style>"),
      /edit\/gone\.png/,
    ],
    [
      (h) => h.replace("</style>", "#root{background:red}</style>"),
      /background on #root/,
    ],
    [
      (h) => h.replace("</head>", "<style>.a{color:red</style></head>"),
      /CSS has a mistake in line \d+ of index\.html/,
    ],
    [
      (h) =>
        h.replace(
          "\nwindow.__timelines",
          "\nMath.random();new Date();setTimeout(tl)\nwindow.__timelines"
        ),
      /Math\.random\(\), Date and setTimeout\(\)/,
    ],
    [
      (h) =>
        h.replace("\nwindow.__timelines", "\nconst = 3\nwindow.__timelines"),
      /script has a mistake in line \d+ of index/,
    ],
    [
      (h) => h.replace('<p class="label">Line 4</p></section>', "<p>x</p>"),
      /isn't closed|more than once|no visible clip/,
    ],
    [(h) => h.replace('data-composition-id="root"', ""), /no #root/],
    [() => "", /empty/],
    [(h) => h.replace("</body>", "<div>loose</div></body>"), /outside #root/],
    [
      (h) =>
        h.replace("</head>", '<script src="https://x.y/a.js"></script></head>'),
      /needs the network/,
    ],
  ]) {
    const undo = await change(two, edit)
    const result = await parts.done(two.dir)
    assert.equal(result.ok, false, String(message))
    assert.match(result.problems.join("\n"), message)
    assert.ok(!result.text.includes("    at "))
    await undo()
  }
  // Words in the text or in a comment are not code.
  const undo = await change(two, (h) =>
    h.replace(
      "\nwindow.__timelines",
      '\n// no Math.random()\nconst day = "Date setTimeout("\nwindow.__timelines'
    )
  )
  const fine = await parts.done(two.dir)
  assert.ok(fine.ok, fine.text)
  assert.match(fine.text, /Still being built: Scenes 1–3 and Scenes 7–9/)
  await undo()
  const joined = await parts.join(dir)
  assert.equal(joined.ok, false)
  assert.deepEqual(joined.missing, [1, 3])
})

test("a changed shared file is a problem, and an old copy of one isn't", async (t) => {
  const { dir, given, made } = await video(t)
  const [one, two] = made.parts
  const inside = (n) =>
    `<div class="clip" id="p${n}-pic" data-start="${n === 1 ? 0 : 24}" data-duration="1" data-track-index="1"><img src="edit/shared.svg"></div>`
  await fill(one, given, { inside: inside(1) })
  await fill(two, given, { inside: inside(2) })
  await writeFile(join(dir, "edit/shared.svg"), "<svg>new</svg>")
  assert.ok((await parts.done(one.dir)).ok)
  await writeFile(join(two.dir, "edit/shared.svg"), "<svg>mine</svg>")
  const result = await parts.done(two.dir)
  assert.match(result.text, /Save yours as edit\/part-2\/shared\.svg/)
  assert.equal(
    await readFile(join(dir, "edit/shared.svg"), "utf8"),
    "<svg>new</svg>"
  )
})

test("splitting again keeps finished parts whose scenes are the same", async (t) => {
  const { dir, given, made } = await video(t)
  for (const part of made.parts) {
    await fill(part, given)
    assert.ok((await parts.done(part.dir)).ok)
  }
  const shared = join(dir, "edit/shared.svg")
  await writeFile(shared, "<svg>newer</svg>")
  await utimes(shared, new Date(), new Date(Date.now() + 5000))
  given.voiceover.scenes[8].show = "Another picture"
  const again = await parts.split(dir, given)
  assert.deepEqual(
    again.parts.map((p) => !!p.done),
    [true, true, false]
  )
  assert.equal(
    await readFile(join(again.parts[0].dir, "edit/shared.svg"), "utf8"),
    "<svg>newer</svg>"
  )
  assert.doesNotMatch(
    await readFile(join(again.parts[2].dir, "index.html"), "utf8"),
    /p3-s9/
  )
  assert.deepEqual((await parts.join(dir)).missing, [3])
  await fill(again.parts[2], given)
  assert.ok((await parts.done(again.parts[2].dir)).ok)
  assert.ok((await parts.join(dir)).ok)
  assert.match(
    (await parts.split(dir, given)).text,
    /All 3 parts were finished before/
  )
})
