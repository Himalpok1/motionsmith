import { _electron as electron, expect } from "@playwright/test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { setTheme } from "./theme-smoke.mjs"

// Get a model, connect a service, hear both and choose the usual voice. Nothing
// is downloaded and nothing leaves this Mac.
delete process.env.ELECTRON_RUN_AS_NODE
const shots = process.env.CHOP_SHOTS
const profile = mkdtempSync(join(tmpdir(), "chop-voices-"))
const root = join(profile, "voices")
process.env.MOTIONSMITH_VOICES = root
// Without the model that hears words, the page offers it.
process.env.HYPERFRAMES_CACHE_DIR = join(profile, "cache")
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
  const problems = []
  p.on("pageerror", (e) => problems.push(String(e)))
  p.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Error occurred in handler"))
      problems.push(m.text())
  })
  const size = (w, h) =>
    app.evaluate(
      ({ BrowserWindow }, [w, h]) =>
        BrowserWindow.getAllWindows()[0].setSize(w, h),
      [w, h]
    )
  const page = p.locator(".audio-browser")
  const button = (name, within = page) =>
    within.getByRole("button", { name, exact: true })
  const row = (name) => page.getByRole("listitem", { name, exact: true })
  const shot = async (name) => {
    if (!shots) return
    mkdirSync(shots, { recursive: true })
    await p.waitForTimeout(400)
    await p.screenshot({ path: join(shots, name + ".png") })
  }
  const everywhere = async (name) => {
    for (const theme of shots ? ["dark", "light"] : ["light"]) {
      await setTheme(app, p, theme)
      for (const [w, h] of [
        [940, 620],
        [1280, 820],
      ]) {
        await size(w, h)
        const extra = await page.evaluate(
          (el) => el.scrollWidth - el.clientWidth
        )
        expect(extra).toBeLessThanOrEqual(0)
        await shot(`${name}-${theme}-${w}`)
      }
    }
  }
  await app.evaluate(({ ipcMain, safeStorage }) => {
    const load = (name) => process.mainModule.require(name)
    const fs = load("node:fs")
    const path = load("node:path")
    const models = load("./voice-models.cjs")
    // Stands in for the download: every file is there, but empty.
    models.install = async (id, { signal, progress }) => {
      progress(40, 100)
      if (globalThis.slow)
        await new Promise((_, stop) =>
          signal.addEventListener("abort", () => stop(signal.reason))
        )
      if (globalThis.broken) throw Error("The download was damaged. Try again.")
      for (const name of [...models.find(id).needs, "ready.json"]) {
        const file = path.join(models.folder(id), name)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, "{}")
      }
    }
    const tone = () => {
      const { wav } = load("./kokoro.cjs")
      const audio = new Float32Array(24000 * 3).map(
        (_, i) => 0.3 * Math.sin(i / 9)
      )
      return wav({ audio: [audio], length: audio.length, rate: 24000 })
    }
    models.speak = async (text, { voice, file }) => {
      globalThis.spoken = { text, voice: voice.id }
      fs.writeFileSync(file, tone())
      return { speed: 1 }
    }
    // A test must not ask for the person's Keychain.
    safeStorage.isAsyncEncryptionAvailable = async () => true
    safeStorage.encryptStringAsync = async (text) =>
      Buffer.from([...Buffer.from(text)].map((n) => n ^ 90))
    safeStorage.decryptStringAsync = async (sealed) => ({
      result: Buffer.from([...sealed].map((n) => n ^ 90)).toString(),
    })
    globalThis.sent = []
    globalThis.fetch = async (url, { headers, body } = {}) => {
      const key = headers?.["x-goog-api-key"]
      globalThis.sent.push({ url: String(url), body: body && JSON.parse(body) })
      if (!String(url).startsWith("https://generativelanguage.googleapis.com/"))
        throw Error("A test must not go online: " + url)
      if (key !== "test-good-key")
        return new Response('{"error":{"message":"Bad key"}}', { status: 403 })
      return Response.json(
        body
          ? {
              steps: [
                {
                  content: [{ type: "audio", data: tone().toString("base64") }],
                },
              ],
            }
          : { voices: [] }
      )
    }
    ipcMain.removeHandler("chop:menu")
    ipcMain.handle("chop:menu", (_, items) => {
      globalThis.menu = items
      return globalThis.pick
    })
  })
  const set = (values) =>
    app.evaluate((_, values) => void Object.assign(globalThis, values), values)
  const pick = async (id) => {
    await set({ pick: id })
    await page.getByRole("button", { name: /^Voice: / }).click()
  }

  await size(1280, 820)
  await button("Open sample project", p).click()
  await expect(p.getByTitle("Composition preview")).toBeVisible()
  await p
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: "Audio", exact: true })
    .click()
  await expect(page.getByRole("heading", { name: "Audio" })).toBeVisible()
  const local = page.getByRole("region", { name: "On this Mac" })
  await expect(local.getByRole("listitem")).toHaveCount(5)
  await expect(
    page.getByRole("region", { name: "Cloud services" }).getByRole("listitem")
  ).toHaveCount(4)
  await expect(page).toContainText("personal videos only")
  await expect(button("Download word timing, 670 MB")).toBeVisible()
  await everywhere("audio-empty")

  // A download can be stopped, can fail, and can be tried again.
  await size(1280, 820)
  await set({ slow: true })
  await button("Download Supertonic 3, 129 MB").click()
  await expect(row("Supertonic 3")).toContainText("40%")
  await shot("audio-download")
  await button("Stop downloading Supertonic 3").click()
  await expect(button("Download Supertonic 3, 129 MB")).toBeVisible()
  await set({ slow: false, broken: true })
  await button("Download Supertonic 3, 129 MB").click()
  await expect(row("Supertonic 3").getByRole("alert")).toContainText("damaged")
  await set({ broken: false })
  await button("Try again: download Supertonic 3, 129 MB").click()
  await expect(button("Hear Supertonic 3")).toBeVisible()

  // Its sample is spoken by its first voice, which is then ready to try.
  await page.getByLabel("Text to say").fill("A line of my own.")
  await button("Hear Supertonic 3").click()
  await expect(button("Stop Supertonic 3")).toBeVisible()
  await expect
    .poll(() => app.evaluate(() => globalThis.spoken))
    .toEqual({ text: "A line of my own.", voice: "supertonic/en/f1" })
  await expect(button("Voice: F1")).toBeVisible()
  await button("Stop Supertonic 3").click()
  // The best voice here is used until the person chooses one.
  await expect(page).toContainText("Used for new videos")
  await pick("supertonic/en/m1")
  await button("Use for new videos").click()
  await expect(page).toContainText("Used for new videos")
  expect(
    JSON.parse(readFileSync(join(root, "default-voice.json"), "utf8")).voice
  ).toBe("supertonic/en/m1")

  // A wrong key stays out. A good one brings the voices.
  const gemini = row("Google Gemini")
  await button("Connect Google Gemini").click()
  const key = gemini.getByLabel("Google Gemini API key")
  await expect(key).toBeFocused()
  await expect(key).toHaveAttribute("type", "password")
  await key.fill("wrong")
  await p.keyboard.press("Enter")
  await expect(gemini.getByRole("alert")).toContainText("refused the API key")
  await shot("audio-key")
  await key.fill("test-good-key")
  await button("Connect", gemini).click()
  await expect(gemini).toContainText("Connected · 30 voices")
  const services = readFileSync(join(profile, "voice-services.json"), "utf8")
  expect(services).not.toContain("test-good-key")
  await gemini
    .getByLabel("Google Gemini model")
    .selectOption("gemini-3.8-flash-lite-tts")
  await expect
    .poll(
      () =>
        JSON.parse(readFileSync(join(profile, "voice-services.json"), "utf8"))
          .gemini.model
    )
    .toBe("gemini-3.8-flash-lite-tts")
  await pick("gemini/Puck")
  await expect(button("Voice: Puck")).toBeVisible()
  await expect(page).toContainText("charges your account")
  const menu = await app.evaluate(() => globalThis.menu)
  expect(menu.find((m) => m.label === "Google Gemini").sublabel).toBe(
    "Sends the script online"
  )
  // 31 languages are chosen one at a time.
  const many = menu.find((m) => m.label === "Supertonic").children
  expect(many).toHaveLength(31)
  expect(many[0].label).toBe("English")
  await page.getByLabel("Delivery").selectOption("Calm")
  await button("Play").click()
  await expect(button("Stop")).toBeVisible()
  await expect
    .poll(() => app.evaluate(() => !!globalThis.sent.at(-1).body))
    .toBe(true)
  const last = await app.evaluate(() => globalThis.sent.at(-1).body)
  expect(last.model).toBe("gemini-3.8-flash-lite-tts")
  expect(last.input[0].content[0]).toEqual({
    type: "text",
    text: "A line of my own.",
    annotations: [{ type: "speech_metadata", style: "calm and unhurried" }],
  })
  await button("Stop").click()
  await everywhere("audio-ready")
  await page
    .getByRole("region", { name: "More voices" })
    .scrollIntoViewIfNeeded()
  await shot("audio-more")

  // Removing asks first, and the usual voice falls back to one that is here.
  await button("Remove Google Gemini").click()
  await button("Cancel", gemini).click()
  await button("Remove Google Gemini").click()
  await button("Remove Google Gemini now").click()
  await expect(button("Connect Google Gemini")).toBeVisible()
  await expect(button("Voice: M1")).toBeVisible()
  await button("Remove Supertonic 3").click()
  await button("Remove Supertonic 3 now").click()
  await expect(button("Download Supertonic 3, 129 MB")).toBeVisible()
  expect(existsSync(join(root, "supertonic"))).toBe(false)
  expect(readdirSync(root)).toEqual(["default-voice.json"])
  await expect(button("Voice: M1")).toHaveCount(0)
  await page.getByLabel("Text to say").press("Escape")
  await expect(page).toHaveCount(0)
  expect(problems).toEqual([])
  console.log("Voices test passed.")
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true })
}
