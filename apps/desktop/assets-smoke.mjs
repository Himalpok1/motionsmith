import { _electron as electron, expect } from "@playwright/test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { setTheme } from "./theme-smoke.mjs"

// Make assets for a style, change them, use them in a message, and find what
// the agent saved by itself.
delete process.env.ELECTRON_RUN_AS_NODE
const shots = process.env.CHOP_SHOTS
const profile = mkdtempSync(join(tmpdir(), "chop-assets-"))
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
    if (m.type() === "error") problems.push(m.text())
  })
  const size = (w, h) =>
    app.evaluate(
      ({ BrowserWindow }, [w, h]) =>
        BrowserWindow.getAllWindows()[0].setSize(w, h),
      [w, h]
    )
  const button = (name, within = p) =>
    within.getByRole("button", { name, exact: true })
  const shot = async (name) => {
    if (!shots) return
    mkdirSync(shots, { recursive: true })
    await p.waitForTimeout(400)
    await p.screenshot({ path: join(shots, name + ".png") })
  }
  // Every state in both appearances, at the smallest and a usual size.
  const everywhere = async (name, check) => {
    for (const theme of shots ? ["dark", "light"] : ["light"]) {
      await setTheme(app, p, theme)
      for (const [w, h] of [
        [940, 620],
        [1280, 820],
      ]) {
        await size(w, h)
        await check?.()
        await shot(`${name}-${theme}-${w}`)
      }
    }
  }
  const page = p.locator(".asset-browser")
  const tile = (name) => page.getByRole("button", { name: "Open " + name })
  const loaded = (art) =>
    expect
      .poll(() =>
        art.locator("img").evaluate((img) => img.complete && img.naturalWidth)
      )
      .toBeGreaterThan(0)
  await size(1280, 820)
  await button("Open sample project").click()
  await expect(p.getByTitle("Composition preview")).toBeVisible()

  await button("Asset library").click()
  await expect(page.getByText("Make it once")).toBeVisible()
  await everywhere("assets-empty")
  await button("Create your first asset").click()
  const editor = p.getByRole("region", { name: "New asset" })
  await expect(button("Draw it", editor)).toBeDisabled()
  await editor.getByRole("button", { name: "Style: none" }).click()
  const styles = p.getByRole("dialog", { name: "Choose a style" })
  await expect(styles.getByRole("option", { name: "Paper cut" })).toBeVisible()
  await expect(styles.getByRole("button", { name: /^Formats/ })).toHaveCount(0)
  await styles.getByRole("option", { name: "Paper cut" }).dblclick()
  await editor.getByLabel("Name").fill("Mia the fox")
  await editor
    .getByLabel("What does it look like?")
    .fill("An orange fox with a scarf")
  await everywhere("assets-new", async () => {
    await expect(button("Draw it", editor)).toBeInViewport()
  })
  // An unfinished asset waits for the user.
  await button("Cancel", editor).click()
  await button("New asset").click()
  await expect(editor.getByLabel("Name")).toHaveValue("Mia the fox")
  await button("Draw it", editor).click()
  await expect(editor).toHaveCount(0)
  await expect(tile("Mia the fox")).toBeVisible()
  await loaded(tile("Mia the fox"))
  await expect(page.getByRole("region", { name: "Paper cut" })).toBeVisible()

  // A drawing that fails can be tried again or dismissed.
  await button("New asset for Paper cut").click()
  await editor.getByLabel("Name").fill("Ghost")
  await editor
    .getByLabel("What does it look like?")
    .fill("Reply without a drawing")
  await button("Draw it", editor).click()
  const failed = page.getByRole("article", { name: "Ghost" })
  await expect(failed).toContainText("without a drawing")
  await shot("assets-failed")
  await button("Try again", failed).click()
  await expect(button("Dismiss", failed)).toBeVisible()
  await button("Dismiss", failed).click()
  await expect(failed).toHaveCount(0)

  // Own pictures, in another style.
  await button("New asset").click()
  await editor.getByRole("button", { name: /^Style: / }).click()
  await styles.getByRole("option", { name: "Swiss grid" }).dblclick()
  await editor.getByLabel("Name").fill("Coffee cup")
  await button("Object", editor).click()
  await button("Use my pictures", editor).click()
  const cup = (fill) => ({
    name: fill + ".svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 70"><path d="M10 10h50v30a20 20 0 0 1-20 20H30a20 20 0 0 1-20-20z" fill="${fill}"/></svg>`
    ),
  })
  await editor
    .locator('input[type="file"]')
    .setInputFiles([cup("black"), cup("white")])
  await editor.getByLabel("Name of picture 2").fill("Empty")
  await everywhere("assets-pictures", async () => {
    await expect(button("Save asset", editor)).toBeInViewport()
  })
  await button("Save asset", editor).click()
  await expect(page.getByRole("heading", { name: "Coffee cup" })).toBeVisible()
  await button("Empty", page).click()
  await loaded(page.locator(".detail-side > .asset-art"))
  await button("Assets", page).click()
  await expect(tile("Coffee cup")).toBeFocused()
  await everywhere("assets-list", async () => {
    const overflow = await page.evaluate(
      (el) => el.scrollWidth - el.clientWidth
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
  await button("Objects", page).click()
  await expect(tile("Mia the fox")).toHaveCount(0)
  await button("All", page).click()

  // Change a drawing, then go back to how it was.
  await tile("Mia the fox").click()
  const art = page.locator(".detail-side > .asset-art img")
  const before = await art.getAttribute("src")
  await button("Change it", page).click()
  await page.getByLabel("What should change?").fill("Make the scarf blue")
  await everywhere("assets-detail")
  await button("Redraw", page).click()
  await expect(art).not.toHaveAttribute("src", before)
  await button("Go back a version", page).click()
  await expect(art).toHaveAttribute("src", before)

  // Use it from its page, from the picker and by typing its name.
  await p.getByRole("button", { name: "New video" }).first().click()
  const entry = p.locator(".entry")
  await entry.click()
  await button("Assets").click()
  const picker = p.getByRole("dialog", { name: "Choose an asset" })
  await expect(picker.getByRole("option")).toHaveCount(2)
  await everywhere("assets-picker")
  await picker.getByLabel("Search assets").fill("cup")
  await expect(picker.getByRole("option")).toHaveCount(1)
  await p.keyboard.press("Enter")
  await expect(picker).toHaveCount(0)
  await expect(entry).toContainText("@Coffee cup")
  await p.keyboard.type("on a table with @mia")
  const mention = p.getByRole("listbox", { name: "Mentions" })
  await expect(mention.getByRole("option").first()).toContainText("Mia the fox")
  await shot("assets-mention")
  await p.keyboard.press("Enter")
  await expect(entry).toContainText("with @Mia the fox")
  await button("Asset library").click()
  await tile("Coffee cup").click()
  await button("Use in a video", page).click()
  await expect(entry).toContainText(/@Mia the fox\s+@Coffee cup/)
  await entry.click()
  await p.keyboard.type("Save a fox")
  await p.keyboard.press("Enter")

  // The agent saved one by itself. The reply leads to it.
  const saved = p.getByRole("group", { name: "Saved to Assets" })
  await expect(saved).toContainText("Rex the fox", { timeout: 20000 })
  await everywhere("assets-saved")
  await button("Mia the fox", p.locator(".sent"))
    .or(p.locator(".sent .chat-mention", { hasText: "Mia the fox" }))
    .first()
    .click()
  await expect(page.getByRole("heading", { name: "Mia the fox" })).toBeVisible()
  await p.goBack().catch(() => {})
  await p.locator("aside .video-row").first().click()
  await saved.getByRole("button").click()
  await expect(page.getByRole("heading", { name: "Rex the fox" })).toBeVisible()
  await expect(page).toContainText("Your agent saved it from")
  await button("Edit", page).click()
  const edit = p.getByRole("region", { name: "Edit asset" })
  await edit.getByLabel("Name", { exact: true }).fill("Rex")
  await button("Save asset", edit).click()
  await expect(
    page.getByRole("heading", { name: "Rex", exact: true })
  ).toBeVisible()
  await button("Delete", page).click()
  await button("Move to Trash", page).click()
  await expect(tile("Rex")).toHaveCount(0)
  await expect(tile("Mia the fox")).toBeVisible()

  // A look leads to its own assets, and they are still there after a restart.
  await button("Style library").click()
  await button("Motion looks").click()
  await button("Open Paper cut").click()
  const own = p.getByRole("region", { name: "Assets for this style" })
  await expect(own.getByRole("button")).toHaveCount(1)
  await button("Create an asset").click()
  await expect(
    editor.getByRole("button", { name: "Style: Paper cut" })
  ).toBeVisible()
  await p.reload()
  await button("Asset library").click()
  await expect(tile("Coffee cup")).toBeVisible()

  // A picture that could run something is refused, and nothing is kept.
  await button("New asset").click()
  await editor.getByRole("button", { name: /^Style: / }).click()
  await styles.getByRole("option", { name: "Swiss grid" }).dblclick()
  await button("Use my pictures", editor).click()
  await editor.locator('input[type="file"]').setInputFiles({
    name: "bad.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><script>1</script></svg>'
    ),
  })
  await button("Save asset", editor).click()
  await expect(editor.getByRole("alert")).toContainText("can’t be used")
  await button("Cancel", editor).click()
  await expect(tile("bad")).toHaveCount(0)
  expect(problems).toEqual([])
  console.log("assets smoke ok")
} catch (error) {
  if (shots) {
    const p = app.windows()[0]
    await p?.screenshot({ path: join(shots, "failure.png") }).catch(() => {})
    writeFileSync(
      join(shots, "failure.txt"),
      (await p
        ?.locator("body")
        .innerText()
        .catch(() => "")) || ""
    )
  }
  throw error
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true })
}
