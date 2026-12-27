import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { promises as fs } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import speech from "./speech.cjs"

const w = (text, start, end) => ({ text, start, end })
const times = (words) => words.map((x) => [x.text, x.start, x.end])

test("a word stretched over a pause ends where its sound ends", () => {
  const words = [
    w("video.", 2.3, 4.16),
    w("The", 4.16, 4.48),
    w("hook", 4.48, 5),
  ]
  assert.deepEqual(times(speech.settle(words, [{ start: 2.8, end: 4.4 }])), [
    ["video.", 2.3, 2.8],
    ["The", 4.4, 4.48],
    ["hook", 4.48, 5],
  ])
})
test("a consonant inside a word is not its end", () => {
  const quiet = [
    { start: 9.35, end: 9.52 },
    { start: 9.87, end: 10.1 },
  ]
  const words = [w("October", 9.28, 10), w("14th", 10, 10.6)]
  assert.deepEqual(times(speech.settle(words, quiet)), [
    ["October", 9.28, 9.87],
    ["14th", 10.1, 10.6],
  ])
})
test("a word said just before a long silence stays before it", () => {
  const words = [w("good", 168.52, 168.84), w("one.", 168.84, 173.16)]
  const [good, one] = speech.settle(words, [{ start: 168.84, end: 173.16 }])
  assert.equal(one.end, 168.84)
  assert.ok(
    good.end <= one.start && one.start < one.end && good.start < good.end
  )
})
test("words keep their order and never overlap", () => {
  const words = Array.from({ length: 40 }, (_, i) =>
    w("w" + i, i * 0.2, i * 0.2 + 0.2)
  )
  const quiet = [0.5, 1.9, 2.3, 5].map((start) => ({ start, end: start + 0.7 }))
  const done = speech.settle(words, quiet)
  done.forEach((x, i) => {
    assert.ok(x.end > x.start)
    if (i) assert.ok(x.start >= done[i - 1].end)
  })
})
test("pauses, filler words and repeated lines are found", () => {
  const words = [
    w("The", 0, 0.2),
    w("first", 0.2, 0.5),
    w("thing,", 0.5, 0.9),
    w("Um,", 1.8, 2.1),
    w("the", 2.8, 3),
    w("first", 3, 3.3),
    w("thing", 3.3, 3.6),
    w("is", 3.6, 3.8),
    w("humming.", 3.8, 4.4),
  ]
  const { pauses, fillers, repeats } = speech.study(words)
  assert.deepEqual(
    pauses.map((p) => [p.start, p.end]),
    [
      [0.9, 1.8],
      [2.1, 2.8],
    ]
  )
  assert.deepEqual(
    fillers.map((f) => f.text),
    ["Um,"]
  )
  assert.deepEqual(
    repeats.map((r) => [r.start, r.end]),
    [[0, 2.8]]
  )
  assert.match(
    speech.describe(words, "assets/a.mp4", "x"),
    /0\.90–1\.80 \(0\.9s\)/
  )
})
test("a sound that has no word is reported, a real pause is not", () => {
  const words = [
    w("specifically", 0, 1),
    w("from", 2, 2.3),
    w("solar", 3, 3.4),
    w("flares.", 3.5, 4),
  ]
  // An "uh" between the first two words, then silence between the next two.
  const quiet = [
    { start: 1.02, end: 1.2 },
    { start: 1.55, end: 2 },
    { start: 2.3, end: 3 },
  ]
  const sounds = speech.unheard(words, quiet)
  assert.deepEqual(sounds, [{ after: "specifically", start: 1.2, end: 1.55 }])
  const text = speech.describe(words, "assets/a.mp4", "x", sounds)
  assert.match(text, /Sounds with no word/)
  assert.match(text, /1\.20–1\.55 after “specifically”/)
  assert.doesNotMatch(speech.describe(words, "a", "x"), /Sounds with no word/)
  assert.deepEqual(speech.unheard(words.slice(2), quiet), [])
})
test("a pause is found under steady noise, and in silence", async (t) => {
  const dir = await fs.mkdtemp(join(tmpdir(), "speech-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  for (const noise of [0, 0.02]) {
    const file = join(dir, noise + ".wav")
    execFileSync("ffmpeg", [
      ..."-v error -y -f lavfi -i".split(" "),
      `aevalsrc='0.4*sin(2*PI*300*t)*(1-between(t,3,4.2))+${noise}*(random(0)*2-1)':d=8:s=16000`,
      file,
    ])
    const found = speech.silences(await speech.loudness(file))
    assert.equal(found.length, 1)
    assert.ok(Math.abs(found[0].start - 3) < 0.05)
    assert.ok(Math.abs(found[0].end - 4.2) < 0.05)
  }
})
test("only clips inside the video can be read", async (t) => {
  const dir = await fs.mkdtemp(join(tmpdir(), "speech-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  await assert.rejects(speech.read(dir, "../../etc/hosts"), /Can’t find/)
  await assert.rejects(speech.read(dir, "assets/none.mp4"), /Can’t find/)
})
