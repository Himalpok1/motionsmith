import { _electron as electron, expect } from "@playwright/test"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { setTheme } from "./theme-smoke.mjs"

// Describe a style in the chat, show it references, change it and save it.
delete process.env.ELECTRON_RUN_AS_NODE
const shots = process.env.CHOP_SHOTS
const profile = mkdtempSync(join(tmpdir(), "chop-style-chat-"))
const palette = readFileSync(join(import.meta.dirname, "public/Palette.png"))
const github = createServer((request, response) => {
  const found = {
    "/repos/paper/motion": JSON.stringify({ default_branch: "main" }),
    "/repos/paper/motion/git/trees/main?recursive=1": JSON.stringify({
      tree: [{ type: "blob", path: "preview.png", size: palette.length }],
    }),
    "/paper/motion/main/preview.png": palette,
  }[request.url]
  response.writeHead(found ? 200 : 404).end(found)
}).listen(0, "127.0.0.1")
await new Promise((resolve) => github.once("listening", resolve))
const start = async () => {
  const app = await electron.launch({
    cwd: import.meta.dirname,
    executablePath: process.env.CHOP_APP || (await import("electron")).default,
    env: {
      ...process.env,
      CHOP_GITHUB_URL: "http://127.0.0.1:" + github.address().port,
    },
    args: [
      ...(process.env.CHOP_APP ? [] : ["."]),
      "--chop-test",
      "--mute-audio",
      "--user-data-dir=" + profile,
    ],
  })
  const p = await app.firstWindow()
  p.setDefaultTimeout(5000)
  return { app, p }
}
let { app, p } = await start()
const problems = []
const listen = () => {
  p.on("pageerror", (e) => problems.push(String(e)))
  p.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text())
  })
}
listen()
try {
  const size = (w, h) =>
    app.evaluate(
      ({ BrowserWindow }, [w, h]) =>
        BrowserWindow.getAllWindows()[0].setSize(w, h),
      [w, h]
    )
  const button = (name) => p.getByRole("button", { name, exact: true })
  const chat = p.locator(".style-chat")
  const box = p.getByLabel("Describe the style")
  // Every state in both appearances, at the smallest and a usual size.
  const everywhere = async (name) => {
    for (const theme of shots ? ["dark", "light"] : ["light"]) {
      await setTheme(app, p, theme)
      for (const [w, h] of [
        [940, 620],
        [1280, 820],
      ]) {
        await size(w, h)
        await expect
          .poll(() =>
            p
              .locator(".style-chat")
              .evaluate((el) =>
                [
                  el,
                  ...el.querySelectorAll(".chat-composer, .draft-side"),
                ].every((node) => node.scrollWidth <= node.clientWidth)
              )
          )
          .toBe(true)
        if (!shots) continue
        mkdirSync(shots, { recursive: true })
        await p.waitForTimeout(500)
        await p.screenshot({ path: join(shots, `${name}-${theme}-${w}.png`) })
      }
    }
  }
  const openChat = async () => {
    await p.getByRole("button", { name: "Style library", exact: true }).click()
    await button("New style").click()
    await expect(chat).toBeVisible()
  }
  await size(1280, 820)
  await button("Open sample project").click()
  await expect(p.getByTitle("Composition preview")).toBeVisible()
  await openChat()
  await expect(box).toBeFocused()
  await everywhere("style-chat-empty")

  // Nothing to send, a wrong link, and a link in the wrong field.
  await button("Send").click()
  await expect(chat.getByRole("alert")).toContainText("Describe the style")
  await p.getByLabel("GitHub link").fill("https://youtu.be/abc")
  await p.keyboard.press("Enter")
  await expect(chat.getByRole("alert")).toContainText("isn’t a GitHub link")
  await p.getByLabel("GitHub link").fill("github.com/paper/motion")
  await p.keyboard.press("Enter")
  await expect(button("Remove https://github.com/paper/motion")).toBeVisible()
  await expect(p.getByLabel("GitHub link")).toHaveValue("")
  await button(
    "Paper cut-outs in warm colours that pop up like a children’s book"
  ).click()
  await expect(box).toHaveValue(/^Paper cut-outs/)
  await box.fill("Warm paper, slow")
  await chat.locator("input[type=file]").setInputFiles([
    { name: "Palette.png", mimeType: "image/png", buffer: palette },
    { name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("hi") },
  ])
  await everywhere("style-chat-ready")

  // Leaving the page keeps what was typed.
  await button("Close styles").click()
  await expect(chat).toHaveCount(0)
  await button("New style").click()
  await expect(box).toHaveValue("Warm paper, slow")
  await expect(button("Remove Palette.png")).toBeVisible()
  await box.press("Enter")

  const draft = p.getByRole("region", { name: "Your style" })
  await expect(draft.getByLabel("Style name")).toHaveValue("Amber Paper")
  await expect(chat.getByRole("log")).toContainText(
    "I looked at 3 of 3 references."
  )
  await expect(chat.getByRole("log")).toContainText("paper/motion")
  await expect(chat.getByRole("log")).not.toContainText("=== STYLE")
  await expect(box).toHaveValue("")
  await expect
    .poll(() =>
      draft.locator(".draft-cover img").evaluate((el) => el.naturalWidth)
    )
    .toBeGreaterThan(0)
  await expect(draft.locator(".draft-colors span")).toHaveCount(3)
  await everywhere("style-chat-draft")

  // In a small window the two sides take turns.
  await size(940, 620)
  const sides = p.getByRole("group", { name: "Show" })
  if (await sides.isVisible()) {
    await expect(draft).toBeHidden()
    await sides.getByRole("button", { name: "Style" }).click()
    await expect(draft).toBeVisible()
    if (shots)
      await p.screenshot({ path: join(shots, "style-chat-side-940.png") })
    await sides.getByRole("button", { name: "Chat" }).click()
  }
  await size(1280, 820)

  // An edit by hand, a suggested reply, and a question that changes nothing.
  await draft.getByLabel("Style name").fill("Ochre Paper")
  await button("Make it slower").click()
  await expect(draft.getByLabel("Style instructions")).toHaveValue(
    /Changed: Make it slower/
  )
  await expect(draft.getByLabel("Style name")).toHaveValue("Ochre Paper")
  await box.fill("Just a question")
  await box.press("Enter")
  await expect(chat.getByRole("log")).toContainText("Nothing changed.")

  // A reply that breaks off can be asked for again, and the draft stays.
  await box.fill("Break it")
  await box.press("Enter")
  await expect(chat.getByRole("alert")).toContainText("incomplete")
  await expect(button("Try again")).toBeVisible()
  await expect(draft.getByLabel("Style name")).toHaveValue("Ochre Paper")

  // Everything is still there after a restart.
  await app.close()
  ;({ app, p } = await start())
  listen()
  await p.locator(".rail").waitFor()
  await size(1280, 820)
  const chat2 = p.locator(".style-chat")
  await p.getByRole("button", { name: "Style library", exact: true }).click()
  await p.getByRole("button", { name: "New style", exact: true }).click()
  await expect(p.getByLabel("Style name")).toHaveValue("Ochre Paper")
  await p.getByLabel("Style name").fill("Ochre")

  // A drawn preview becomes the cover.
  await p.getByRole("button", { name: "Draw a preview" }).click()
  await expect(p.getByRole("button", { name: "Draw again" })).toBeVisible()
  await p.getByRole("button", { name: "Use as preview: Drawn" }).click()
  await p.getByRole("button", { name: "Save style", exact: true }).click()
  await expect(chat2).toHaveCount(0)
  const card = p.locator('[data-style="Ochre"]')
  await expect(card).toBeVisible()
  await expect
    .poll(() => card.locator("img").evaluate((el) => el.naturalWidth))
    .toBe(640)
  const style = await p.evaluate(async () =>
    (await window.chop.styles()).find((s) => s.name === "Ochre")
  )
  expect(style.links).toEqual(["https://github.com/paper/motion"])
  expect(style.detail).toContain("Changed: Make it slower")
  expect(style.assets.map((a) => a.name)).toEqual([
    "Palette.png",
    "notes.md",
    "From paper-motion.png",
  ])
  expect(style.assets.some((a) => a.media === style.cover)).toBe(false)

  // A draft that is close to a saved style can update it, or stay on its own.
  await p.getByRole("button", { name: "New style", exact: true }).click()
  await p.getByLabel("Describe the style").fill("Close to the paper one")
  await p.getByLabel("Describe the style").press("Enter")
  const similar = p.getByRole("group", { name: "Similar style" })
  await expect(similar).toContainText("close to your style Ochre")
  await everywhere("style-chat-similar")
  await size(1280, 820)
  await similar.getByRole("button", { name: "Update the old one" }).click()
  const side = p.getByRole("region", { name: "Your style" })
  await expect(side).toContainText("Saving updates Ochre")
  await expect(similar).toHaveCount(0)
  await expect(p.getByLabel("Style name")).toHaveValue("Ochre")
  await expect(p.getByLabel("Style name")).not.toBeEditable()
  // It keeps its preview, and shows what the update does to the text.
  await expect
    .poll(() =>
      side.locator(".draft-cover img").evaluate((el) => el.naturalWidth)
    )
    .toBe(640)
  await side.getByText("What changes").click()
  await expect(side.locator(".draft-changes li")).toHaveCount(1)
  await expect(side.locator(".draft-changes li")).toContainText("Folds")
  await everywhere("style-chat-update")
  await size(1280, 820)
  // Changing one's mind brings the new style back.
  await side.getByRole("button", { name: "Keep as a new style" }).click()
  await expect(p.getByLabel("Style name")).toHaveValue("Amber Paper")
  await expect(similar).toHaveCount(0)
  await p.getByRole("button", { name: "Start over" }).click()
  await p.getByRole("button", { name: "Discard" }).click()
  await p.getByLabel("Describe the style").fill("Close to the paper one")
  await p.getByLabel("Describe the style").press("Enter")
  await similar.getByRole("button", { name: "Update the old one" }).click()
  await p.getByRole("button", { name: "Update style", exact: true }).click()
  await expect(p.locator(".style-chat")).toHaveCount(0)
  await expect(p.locator('[data-style="Ochre"]')).toHaveCount(1)
  const all = await p.evaluate(() => window.chop.styles())
  const updated = all.find((s) => s.name === "Ochre")
  expect(all.filter((s) => s.id === style.id)).toHaveLength(1)
  expect(updated.id).toBe(style.id)
  expect(updated.detail).toBe(
    style.detail.replace(
      "0.4 seconds.",
      "0.4 seconds.\n\n**Folds** Edges fold up in 0.3 seconds."
    )
  )
  expect(updated.cover).toBe(style.cover)
  expect(updated.links).toEqual(style.links)
  expect(updated.assets).toEqual(style.assets)

  // The next style starts clean, and can be thrown away.
  await p.getByRole("button", { name: "New style", exact: true }).click()
  await expect(p.getByLabel("Describe the style")).toHaveValue("")
  await p.getByLabel("Describe the style").fill("Another")
  await p.getByLabel("Describe the style").press("Enter")
  await expect(p.getByLabel("Style name")).toHaveValue("Amber Paper")
  // Words alone have no picture, so one is drawn.
  await expect(p.getByRole("button", { name: "Draw again" })).toBeVisible()
  await p.getByRole("button", { name: "Start over" }).click()
  await p.getByRole("button", { name: "Discard" }).click()
  await expect(p.locator(".chat-welcome")).toBeVisible()
  await p
    .getByRole("button", { name: "Fill in the details yourself instead" })
    .click()
  await expect(p.locator(".style-editor")).toBeVisible()
  expect(problems).toEqual([])
  console.log("Passed creating a style in a chat")
} catch (error) {
  console.error(problems)
  if (shots) {
    mkdirSync(shots, { recursive: true })
    await p.screenshot({ path: join(shots, "failed.png") }).catch(() => {})
  }
  throw error
} finally {
  await app.close()
  github.close()
  rmSync(profile, { recursive: true, force: true })
}
