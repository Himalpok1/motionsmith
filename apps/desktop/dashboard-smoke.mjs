import { _electron as electron, expect } from "@playwright/test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { tmpdir } from "node:os"
import { setTheme } from "./theme-smoke.mjs"

// Look at usage, clear temporary files and let the helper fix a style.
delete process.env.ELECTRON_RUN_AS_NODE
const shots = process.env.CHOP_SHOTS
const profile = mkdtempSync(join(tmpdir(), "chop-dashboard-"))
const write = (path, data) => {
  mkdirSync(dirname(join(profile, path)), { recursive: true })
  writeFileSync(join(profile, path), data)
}
const now = Date.now()
const none = { input: 0, cached: 0, write: 0, write1h: 0, output: 0 }
const rows = []
const names = [
  "Kyoto trailer",
  "How volcanoes work",
  "Product promo for a very long headphone name",
  "Deleted one",
]
for (let d = 0; d < 88; d++) {
  const at = now - d * 86400000 - 1000
  const much = 1 + Math.abs(Math.sin(d * 1.7)) * 3
  const row = (more) =>
    rows.push({
      at,
      kind: "video",
      ...none,
      video: "v" + (d % 4),
      title: names[d % 4],
      ...more,
    })
  row({
    provider: "claude",
    model: "claude-opus-5-6",
    input: 4000,
    cached: Math.round(2e6 * much),
    write1h: 60000,
    output: Math.round(14000 * much),
    usd: 1.1 * much,
  })
  if (d % 2)
    row({
      provider: "codex",
      model: "gpt-6.3-astra",
      input: 40000,
      cached: 400000,
      output: 9000,
      usd: 0.6 * much,
      kind: "style",
      video: undefined,
    })
  if (d % 3 === 0)
    row({
      provider: "api",
      model: "qwen3-coder-30b",
      connection: "LM Studio",
      local: true,
      input: 90000,
      output: 4000,
      kind: "title",
      video: undefined,
    })
  if (d % 9 === 0)
    row({
      provider: "api",
      model: "mystery-1",
      connection: "Some server",
      local: false,
      input: 9000,
      output: 400,
      kind: "suggestions",
      video: undefined,
    })
}
write("usage.jsonl", rows.map((r) => JSON.stringify(r)).join("\n") + "\n")
write("usage-state.json", JSON.stringify({ started: now, imported: now }))
write("Media Cache/history/a/blob", Buffer.alloc(6e6, 1))
write("Voices/note", "x")
const style = "12222222-2222-4222-8222-222222222222"
const folder = join("Test Library/Styles", style)
const detail =
  "**Look** Clay shapes. ".padEnd(15988, "Soft light. ") + "and then the"
write(
  join(folder, "style.json"),
  JSON.stringify({
    id: style,
    name: "Clay-Town-Stage",
    displayName: "Clay Town Stage",
    assets: [],
    links: [],
    version: "one",
  })
)
write(join(folder, "style.md"), detail)
write(
  "Test Library/Styles/33333333-3333-4333-8333-333333333333/style.json",
  "{"
)

const app = await electron.launch({
  cwd: import.meta.dirname,
  executablePath: process.env.CHOP_APP || (await import("electron")).default,
  env: { ...process.env, MOTIONSMITH_VOICES: join(profile, "Voices") },
  args: [
    ...(process.env.CHOP_APP ? [] : ["."]),
    "--chop-test",
    "--mute-audio",
    "--user-data-dir=" + profile,
  ],
})
const problems = []
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(8000)
  p.on("pageerror", (e) => problems.push(String(e)))
  p.on("console", (m) => m.type() === "error" && problems.push(m.text()))
  const button = (name) => p.getByRole("button", { name, exact: true })
  const size = (w, h) =>
    app.evaluate(
      ({ BrowserWindow }, [w, h]) =>
        BrowserWindow.getAllWindows()[0].setSize(w, h),
      [w, h]
    )
  const page = p.locator(".dashboard")
  const everywhere = async (name) => {
    for (const theme of shots ? ["dark", "light"] : ["light"]) {
      await setTheme(app, p, theme)
      for (const [w, h] of [
        [940, 620],
        [1280, 820],
      ]) {
        await size(w, h)
        await expect.poll(() => p.evaluate(() => innerWidth)).toBe(w)
        // Nothing is cut off at the side, and the rail still fits.
        const over = await page.evaluate((el) =>
          [...el.querySelectorAll(".page-results, .page-results > *")]
            .filter((n) => n.scrollWidth > n.clientWidth + 1)
            .map((n) => n.className)
        )
        expect(over).toEqual([])
        const rail = await p
          .locator(".rail")
          .evaluate((el) => el.scrollHeight - el.clientHeight)
        expect(rail).toBeLessThanOrEqual(1)
        if (shots) {
          mkdirSync(shots, { recursive: true })
          await p.waitForTimeout(350)
          await p.screenshot({
            path: join(shots, `dashboard-${name}-${theme}-${w}.png`),
          })
        }
      }
    }
  }
  await button("Open sample project").click()
  await expect(p.getByTitle("Composition preview")).toBeVisible()
  await p.locator(".rail").getByRole("button", { name: "Dashboard" }).click()
  const order = await p
    .locator(".rail > button")
    .evaluateAll((all) => all.map((b) => b.textContent.trim()))
  expect(order.slice(-2)).toEqual(["Audio", "Dashboard"])

  // Usage
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
  for (const name of ["Today", "Last 7 days", "Last 30 days", "Last 90 days"])
    await expect(
      page.getByRole("button", { name: new RegExp("^" + name) })
    ).toContainText("$")
  await page.getByRole("button", { name: /^Last 30 days/ }).click()
  const models = page.getByRole("region", { name: "By model" })
  await expect(models.getByRole("row", { name: /Opus 5\.6/ })).toContainText(
    "$"
  )
  await expect(
    models.getByRole("row", { name: /GPT-6\.3 Astra/ })
  ).toContainText("$")
  await expect(models.getByRole("row", { name: /qwen3/ })).toContainText(
    "Free on your Mac"
  )
  await expect(models.getByRole("row", { name: /mystery/ })).toContainText(
    "No price known"
  )
  await page.locator(".usage-plot").focus()
  await p.keyboard.press("ArrowLeft")
  await expect(page.locator(".usage-tip")).toContainText("Claude")
  await everywhere("usage")
  await page.getByRole("button", { name: /^Last 90 days/ }).click()
  await page.getByRole("button", { name: "Tokens", exact: true }).click()
  await page.locator(".usage-bars > div").nth(80).hover()
  await expect(page.locator(".usage-tip")).toBeVisible()
  await everywhere("usage-90")

  // Storage
  await button("Storage").click()
  await expect(page.getByText("used by Cast Rapid")).toBeVisible()
  const history = join(profile, "Media Cache/history")
  await page
    .getByRole("button", { name: "List Folders that don’t open" })
    .click()
  await everywhere("storage")
  await page
    .locator(".space-head")
    .getByRole("button", { name: /^Clear/ })
    .click()
  await button("Cancel").click()
  expect(existsSync(history)).toBe(true)
  await page
    .locator(".space-head")
    .getByRole("button", { name: /^Clear/ })
    .click()
  await button("Delete").click()
  await expect(page.getByText("6 MB is free again.")).toBeVisible()
  await expect(page.getByText("Nothing to clean up")).toBeVisible()
  expect(existsSync(history)).toBe(false)
  expect(existsSync(join(profile, folder))).toBe(true)

  // Helper
  await page.getByRole("button", { name: /^Helper/ }).click()
  await expect(
    page.getByText("The instructions stop in the middle")
  ).toBeVisible()
  await button("Check everything").click()
  await expect(page.getByText("One of them stops in the middle.")).toBeVisible()
  await expect(page.getByText("The ending is missing")).toBeVisible()
  await expect(
    page.getByText("The instructions stop in the middle")
  ).toHaveCount(0)
  await expect(page.getByText("Invented")).toHaveCount(0)
  await expect(page.getByText("Delete the settings")).toHaveCount(0)
  await page.getByText("Show the change").click()
  await everywhere("helper")
  const text = () => readFileSync(join(profile, folder, "style.md"), "utf8")
  expect(text()).toBe(detail)
  await button("Apply fix").click()
  await expect(page.getByText("Changed: Clay Town Stage")).toBeVisible()
  expect(text().endsWith("and then it settles.")).toBe(true)
  await button("Undo the change to Clay Town Stage").click()
  await expect(
    page.getByText("The instructions stop in the middle")
  ).toBeVisible()
  expect(text()).toBe(detail)
  await page.getByLabel("Message to the helper").fill("How many videos?")
  await p.keyboard.press("Enter")
  await expect(page.getByText(/^You have 1 videos and 1 styles/)).toBeVisible()
  await button("Trash A style · 33333333").click()
  await button("Move").click()
  await expect(page.getByText("A style folder doesn’t open")).toHaveCount(0)
  // The helper's own work is counted too.
  await page.getByRole("button", { name: /^Usage/ }).click()
  expect(readFileSync(join(profile, "usage.jsonl"), "utf8")).toContain(
    '"kind":"helper"'
  )
  await page.getByRole("button", { name: /^Helper/ }).click()
  await page.getByRole("button", { name: "Open style" }).first().click()
  await expect(p.locator("main")).toHaveAttribute("data-page", "styles")
  await expect(p.getByText("Clay Town Stage").first()).toBeVisible()
  expect(problems).toEqual([])
  console.log("Passed usage, storage clean-up, helper findings, fixes and undo")
} catch (error) {
  console.log(
    await app
      .windows()[0]
      ?.locator("body")
      .innerText()
      .catch(() => "")
  )
  console.log(problems)
  throw error
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true })
}
