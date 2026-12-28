import { _electron as electron, expect } from "@playwright/test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { tmpdir } from "node:os"
import { setTheme } from "./theme-smoke.mjs"

// Review a storyboard, change it, hear a line, then record and hand it over.
delete process.env.ELECTRON_RUN_AS_NODE
const shots = process.env.CHOP_SHOTS
const profile = mkdtempSync(join(tmpdir(), "chop-storyboard-"))
const kokoro = join(profile, "voices/kokoro-v1.0")
process.env.MOTIONSMITH_VOICES = dirname(kokoro)
const app = await electron.launch({
  cwd: import.meta.dirname,
  executablePath: process.env.CHOP_APP || (await import("electron")).default,
  args: [
    ...(process.env.CHOP_APP ? [] : ["."]),
    "--chop-test",
    "--mute-audio",
    "--user-data-dir=" + profile,
  ],
})
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(8000)
  const size = (w, h) =>
    app.evaluate(
      ({ BrowserWindow }, [w, h]) =>
        BrowserWindow.getAllWindows()[0].setSize(w, h),
      [w, h]
    )
  const button = (name) => p.getByRole("button", { name, exact: true })
  const shot = async (name) => {
    if (!shots) return
    mkdirSync(shots, { recursive: true })
    await p.waitForTimeout(400)
    await p.screenshot({ path: join(shots, name + ".png") })
  }
  await size(1280, 820)
  await button("Open sample project").click()
  await expect(p.getByTitle("Composition preview")).toBeVisible()
  const page = readdirSync(profile, { recursive: true }).find(
    (file) =>
      file.endsWith("index.html") &&
      /\bdata-composition-id=/.test(readFileSync(join(profile, file), "utf8"))
  )
  await p.getByRole("button", { name: "New video" }).first().click()
  const toggle = button("Draft storyboard")
  await size(940, 620)
  await shot("storyboard-new-940")
  await size(1280, 820)
  await toggle.click()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await shot("storyboard-new")
  // The choice stays with the draft.
  await p.locator("aside").getByText("Orbit · Sample").first().click()
  await expect(toggle).toHaveCount(0)
  await p.getByRole("button", { name: "New video" }).first().click()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await p.locator(".entry").click()
  await p.keyboard.type("Hello")
  await p.keyboard.press("Enter")
  await expect(p.locator(".sent")).toContainText("Storyboard first")

  const dir = dirname(join(profile, page))
  mkdirSync(join(dir, "edit"), { recursive: true })
  const file = join(dir, "edit/storyboard.json")
  const read = () => JSON.parse(readFileSync(file, "utf8"))
  writeFileSync(
    file,
    JSON.stringify({
      title: "Why your coffee goes cold",
      look: "SwissGrid",
      voice: "Samantha",
      scenes: [
        {
          id: "hook",
          say: "Your coffee is cooling faster than you think.",
          show: "Overhead cup fills the frame, steam curling off it",
        },
        {
          id: "numbers",
          say: "In the first five minutes, it can lose ten degrees. Most of that escapes from the top.",
          show: "A thermometer drops while arrows rise from the surface",
          look: "Blueprint",
          use: ["BarRise"],
        },
        { id: "beat", show: "A lid drops on", seconds: 2 },
        {
          id: "end",
          say: "So put a lid on it.",
          show: "The lid fills the frame",
        },
      ],
    })
  )
  await p.reload()
  await p.locator("aside").getByText("Orbit · Sample").first().click()
  const card = p.locator(".storyboard-card")
  await expect(card).toContainText("4 scenes")
  await expect(card).toContainText("personal use only")
  await expect(card).toContainText("Swiss grid, Blueprint")
  const view = p.getByRole("region", { name: "Storyboard" })
  for (const theme of ["dark", "light"]) {
    await setTheme(app, p, theme)
    for (const [w, h] of [
      [940, 620],
      [1280, 820],
    ]) {
      await size(w, h)
      await shot(`storyboard-card-${theme}-${w}`)
      await button("Review").click()
      await expect(view.getByRole("listitem")).toHaveCount(4)
      const overflow = await view.evaluate(
        (el) => el.scrollWidth - el.clientWidth
      )
      expect(overflow).toBeLessThanOrEqual(0)
      await shot(`storyboard-${theme}-${w}`)
      await view.getByRole("button", { name: "Done" }).click()
    }
  }
  await button("Review").click()
  // Looks are chosen by their picture. Shots and formats aren't offered.
  const look = view.getByLabel("Main look", { exact: false }).first()
  await expect(look).toContainText("Swiss grid")
  await expect(look.locator("img")).toBeVisible()
  await look.click()
  const picker = p.getByRole("dialog", { name: "Choose a look" })
  await expect(
    picker.getByRole("option", { name: "Swiss grid" })
  ).toHaveAttribute("aria-selected", "true")
  await expect(picker.getByRole("option", { name: "Bar chart" })).toHaveCount(0)
  await expect(
    picker.getByRole("option", { name: "Cut to the beat" })
  ).toHaveCount(0)
  await shot("storyboard-looks")
  await picker.getByRole("option", { name: "Paper cut" }).click()
  await picker.getByRole("button", { name: "Use look" }).click()
  await expect(look).toContainText("Paper cut")
  await expect.poll(() => read().look).toBe("PaperCut")
  await look.click()
  await picker.getByRole("button", { name: "Let the agent choose" }).click()
  await expect(look).toContainText("Agent chooses")
  await look.click()
  await p.keyboard.type("swiss")
  await p.keyboard.press("Enter")
  await expect(look).toContainText("Swiss grid")

  // Each scene shows its own look and shots, and can change them.
  const styleOf = (n) =>
    view.getByRole("group", { name: "Style of scene " + n })
  const lookOf = (n) =>
    styleOf(n).getByRole("button", { name: "Look of scene " + n })
  const sceneLook = p.getByRole("dialog", {
    name: "Choose a look for scene 1",
  })
  await expect(lookOf(1)).toHaveText("Main look")
  await expect(lookOf(1).locator("img")).toBeVisible()
  await expect(lookOf(2)).toHaveText("Blueprint")
  await expect(lookOf(2).locator("img")).toBeVisible()
  await expect(styleOf(2)).toContainText("Bar chart")
  await expect(view).toContainText("2 looks")
  await lookOf(1).click()
  await expect(
    sceneLook.getByRole("option", { name: "Swiss grid" })
  ).toHaveAttribute("aria-selected", "true")
  await p.keyboard.type("silent")
  await p.keyboard.press("Enter")
  await expect(lookOf(1)).toHaveText("Silent film")
  await expect(view).toContainText("3 looks")
  await expect.poll(() => read().scenes[0].look).toBe("SilentFilm")
  await lookOf(1).click()
  await sceneLook.getByRole("button", { name: "Same as the main look" }).click()
  await expect(lookOf(1)).toHaveText("Main look")
  await expect.poll(() => read().scenes[0].look).toBe(undefined)
  await button("Add a shot or effect to scene 1").click()
  const adding = p.getByRole("dialog", { name: "Add to scene 1" })
  await expect(adding.locator(".picker-kinds button")).toHaveText([
    /^Formats/,
    /^Shots/,
    /^Effects/,
  ])
  await expect(adding.getByRole("button", { name: /^Shots/ })).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await shot("storyboard-add")
  await p.keyboard.type("title slam")
  await p.keyboard.press("Enter")
  await expect(styleOf(1)).toContainText("Title slam")
  await expect.poll(() => read().scenes[0].use?.join()).toBe("TitleSlam")
  await shot("storyboard-mixed")
  await button("Remove Title slam from scene 1").click()
  await expect.poll(() => read().scenes[0].use).toBe(undefined)
  await expect(button("Add a shot or effect to scene 1")).toBeFocused()
  // A main look that is still open counts as one of them.
  await look.click()
  await picker.getByRole("button", { name: "Let the agent choose" }).click()
  await expect(view).toContainText("2 looks")
  await look.click()
  await p.keyboard.type("swiss")
  await p.keyboard.press("Enter")
  await button("Use one look").click()
  await expect(lookOf(2)).toHaveText("Main look")
  await expect(button("Use one look")).toHaveCount(0)
  await expect(look).toBeFocused()
  await expect(styleOf(2)).toContainText("Bar chart")
  await expect.poll(() => read().scenes[1].look).toBe(undefined)
  const says = view.getByLabel("Says")
  await says.first().fill("Your coffee is going cold.")
  await button("Move scene 4 up").click()
  await button("Remove scene 4").click()
  await expect
    .poll(() =>
      read()
        .scenes.map((s) => s.id)
        .join()
    )
    .toBe("hook,numbers,end")
  expect(read().scenes[0].say).toBe("Your coffee is going cold.")
  await button("Add scene").click()
  await expect(view).toContainText("Scene 4 is empty")
  await expect(view.getByRole("button", { name: "Make video" })).toBeDisabled()
  // Adding a scene puts the cursor in its line. Wait, or it takes this text.
  await expect(says.last()).toBeFocused()
  await view.getByLabel("Shows").last().fill("The title")
  await button("Hear scene 1").click()
  await expect(button("Hear scene 1")).toHaveCount(0)
  await expect(button("Hear scene 1")).toBeVisible()
  // What was heard is what goes in the video.
  const kept = readdirSync(join(dir, "edit/voice"))
  expect(kept.filter((f) => f.endsWith(".wav"))).toHaveLength(1)

  // Pauses, volume and how a name is said belong to the whole video.
  await view.getByLabel("Pauses").selectOption("Long")
  await view.getByLabel("Voice volume").selectOption("70%")
  await expect(view.getByLabel("Delivery")).toBeDisabled()
  // How a line is said is kept, and it says when a voice can't do it.
  await view
    .getByLabel("How it is said")
    .first()
    .fill("Whispering, trying not to be heard")
  await expect
    .poll(() => read().scenes[0].direction)
    .toBe("Whispering, trying not to be heard")
  await expect(view).toContainText("can’t act, so these directions")
  await expect(button("Connect a voice that can")).toBeVisible()
  await shot("storyboard-direction")
  await view.getByRole("button", { name: "Pronunciation: As written" }).click()
  await view.getByLabel("Word 1", { exact: true }).fill("coffee")
  await view.getByLabel("Sound of word 1").fill("cawfee")
  await expect(
    view.getByRole("button", { name: "Pronunciation: 1 word" })
  ).toBeVisible()
  await expect
    .poll(() => [read().pause, read().volume, read().pronunciation])
    .toEqual([1.2, 0.7, [{ word: "coffee", say: "cawfee" }]])
  await shot("storyboard-pronunciation")
  // One scene can have its own voice.
  const speakerOf = (n) =>
    view.getByRole("group", { name: "Voice of scene " + n })
  const choose = (id) =>
    app.evaluate(({ ipcMain }, id) => {
      globalThis.menus = []
      ipcMain.removeHandler("chop:menu")
      ipcMain.handle("chop:menu", (_, items) => {
        globalThis.menus.push(items)
        return id
      })
    }, id)
  const other = await p.evaluate(async () =>
    (await window.chop.voices()).find(
      (v) => v.name !== "Samantha" && v.language.startsWith("en")
    )
  )
  await choose(other.id)
  await expect(speakerOf(2)).toHaveText("VoiceMain voice")
  await speakerOf(2).getByRole("button").click()
  await expect(speakerOf(2)).toContainText(other.name)
  await expect.poll(() => read().scenes[1].voice).toBe(other.id)
  await shot("storyboard-voices")
  await choose("main")
  await speakerOf(2).getByRole("button").click()
  await expect(speakerOf(2)).toHaveText("VoiceMain voice")
  await expect.poll(() => read().scenes[1].voice).toBe(undefined)
  await view.getByRole("button", { name: "Make video" }).click()
  await expect(p.locator(".sent").last()).toContainText(
    "Make the video from this storyboard."
  )
  await expect(card).toHaveCount(0)
  const made = JSON.parse(
    readFileSync(join(dir, "edit/voiceover.json"), "utf8")
  )
  expect(made.scenes.map((s) => !!s.voice)).toEqual([true, true, true, false])
  expect(made.audio[0]).toContain('data-volume="0.7"')
  expect(made.scenes[0].words[1][0]).toBe("coffee")
  for (const scene of made.scenes)
    if (scene.voice) expect(existsSync(join(dir, scene.voice.src))).toBe(true)
  // It can be opened again once it is approved.
  await button("Storyboard").click()
  await expect(view).toContainText("4 scenes · 0:")

  // Get voices that may be published. Nothing is really downloaded here.
  await app.evaluate((_, dir) => {
    const load = (name) => process.mainModule.require(name)
    const fs = load("node:fs")
    load("./kokoro.cjs").install = async ({ signal, progress }) => {
      progress(40, 100)
      if (globalThis.slowVoices)
        await new Promise((_, stop) =>
          signal.addEventListener("abort", () => stop(signal.reason))
        )
      fs.mkdirSync(dir, { recursive: true })
      for (const [name, size] of [
        ["kokoro-v1.0.onnx", 325532387],
        ["voices-v1.0.bin", 28214398],
      ]) {
        fs.writeFileSync(dir + "/" + name, "")
        fs.truncateSync(dir + "/" + name, size)
      }
    }
    globalThis.slowVoices = true
  }, kokoro)
  const get = view.getByRole("button", { name: /^Get free voices/ })
  await get.click()
  await expect(view).toContainText("Downloading Kokoro’s voices, 40%")
  await shot("storyboard-download")
  await view.getByRole("button", { name: "Stop", exact: true }).click()
  await expect(get).toBeVisible()
  await app.evaluate(() => (globalThis.slowVoices = false))
  await get.click()
  await expect(view.locator(".voice-choice")).toContainText("Heart")
  await expect(view).not.toContainText("personal videos only")
  await expect.poll(() => read().voice).toBe("kokoro/af_heart")

  // Without a voice, every scene has a length the user can set.
  writeFileSync(
    file,
    JSON.stringify({
      voice: "none",
      scenes: [
        { id: "hook", say: "Mac Studio", show: "The logo", seconds: 6 },
        { id: "box", say: "The box", show: "The box", seconds: 7 },
      ],
    })
  )
  await p.reload()
  await p.locator("aside").getByText("Orbit · Sample").first().click()
  await button("Review").click()
  await expect(view).toContainText("2 scenes · about 0:13")
  await expect(view.getByLabel("Seconds for scene 1")).toHaveValue("6")
  await view.getByLabel("Seconds for scene 1").fill("9")
  await expect.poll(() => read().scenes[0].seconds).toBe(9)
  await expect(view).toContainText("about 0:16")
  await shot("storyboard-no-voice")
  await expect(p.getByText("PageError")).toHaveCount(0)
  console.log("Storyboard test passed.")
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true })
}
