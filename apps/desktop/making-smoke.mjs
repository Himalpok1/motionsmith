import { _electron as electron, expect } from "@playwright/test"
import {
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

// While an approved storyboard is being built, the chat plays its narration
// and shows a picture of every scene that is drawn.
delete process.env.ELECTRON_RUN_AS_NODE
const shots = process.env.CHOP_SHOTS
const profile = mkdtempSync(join(tmpdir(), "chop-making-"))
process.env.MOTIONSMITH_VOICES = join(profile, "voices")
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
const page = (clips, extra = "") =>
  `<!doctype html><html><head><meta charset="utf-8"><style>#root{position:relative;width:1080px;height:1920px;background:#000}.clip{position:absolute;inset:0;display:grid;place-items:center;font:bold 260px system-ui;color:#fff}</style></head><body><div id="root" data-composition-id="root" data-width="1080" data-height="1920" data-start="0" data-duration="TOTAL"${extra}>${clips}</div></body></html>`
const clip = (scene, color) =>
  `<div class="clip" id="c-${scene.id}" data-start="${scene.start}" data-duration="${scene.duration}" data-track-index="1" style="background:${color}">${scene.id}</div>`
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
    await p.waitForTimeout(600)
    await p.screenshot({ path: join(shots, name + ".png") })
  }
  await size(1280, 820)
  await button("Open sample project").click()
  await expect(p.getByTitle("Composition preview")).toBeVisible()
  const sample = readdirSync(profile, { recursive: true }).find(
    (file) =>
      file.endsWith("index.html") &&
      /\bdata-composition-id=/.test(readFileSync(join(profile, file), "utf8"))
  )
  const dir = dirname(join(profile, sample))
  mkdirSync(join(dir, "edit"), { recursive: true })
  writeFileSync(join(dir, "edit/wait"), "")
  writeFileSync(
    join(dir, "edit/storyboard.json"),
    JSON.stringify({
      title: "Coffee",
      look: "SwissGrid",
      voice: "Samantha",
      size: "9:16",
      scenes: [
        { id: "one", say: "Your coffee is cooling.", show: "A cup steams" },
        { id: "two", say: "Ten degrees are gone.", show: "Arrows rise" },
        { id: "three", say: "Put a lid on it.", show: "A lid drops" },
      ],
    })
  )
  await p.reload()
  await p.locator("aside").getByText("Orbit · Sample").first().click()
  await button("Make video").click()
  const peek = p.getByRole("region", { name: "Sneak peek" })
  await expect(peek).toContainText("The narration is ready", { timeout: 60000 })
  const tiles = peek.getByRole("list", { name: "Scenes" })
  // The old cut of the sample isn't a picture of the new video.
  await expect(
    tiles.getByRole("button", { name: /not drawn yet/ })
  ).toHaveCount(3)
  for (const theme of ["dark", "light"]) {
    await setTheme(app, p, theme)
    await shot("making-waiting-" + theme)
  }

  // It plays through, and the words follow.
  await peek.getByRole("button", { name: "Listen" }).click()
  await expect(peek.locator('blockquote [data-state="now"]')).toBeVisible()
  await expect(peek).toContainText("Scene 2 of 3", { timeout: 8000 })
  await peek.getByRole("button", { name: "Pause" }).click()
  const held = await peek.locator("time").textContent()
  await p.waitForTimeout(1200)
  await expect(peek.locator("time")).toHaveText(held)

  // A part that is still being built already shows its scenes.
  const plan = JSON.parse(
    readFileSync(join(dir, "edit/voiceover.json"), "utf8")
  )
  const write = (path, html) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), html.replace("TOTAL", plan.duration))
  }
  const [one, two, three] = plan.scenes
  write(
    "edit/parts/parts.json",
    JSON.stringify({ parts: [{ n: 1 }, { n: 2 }] })
  )
  write("edit/parts/1/index.html", page(clip(one, "#cc3355")))
  // One flat colour is a page without its script, not a picture.
  write(
    "edit/parts/2/index.html",
    page(clip({ ...three, id: "" }, "#335577").replace(/>c-</, "><"))
  )
  mkdirSync(join(dir, "edit/shared"), { recursive: true })
  writeFileSync(
    join(dir, "edit/shared/red-cup.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="red"/></svg>'
  )
  await expect(
    tiles.getByRole("button", { name: "Scene 1, drawn" })
  ).toBeVisible({ timeout: 25000 })
  await expect(peek).toContainText("1 of 3 scenes drawn")
  await expect
    .poll(() =>
      peek
        .getByAltText("red cup")
        .evaluate((img) => img.complete && img.naturalWidth)
    )
    .toBeGreaterThan(0)
  await p.waitForTimeout(6000)
  await expect(peek).toContainText("1 of 3 scenes drawn")

  // The joined video adds the rest.
  write(
    "index.html",
    page(clip(one, "#cc3355") + clip(two, "#338855") + clip(three, "#335577"))
  )
  await expect(peek).toContainText("3 of 3 scenes drawn", { timeout: 25000 })
  await tiles.getByRole("button", { name: "Scene 1, drawn" }).click()
  await expect(peek.getByAltText("Scene 1, first version")).toBeVisible()
  // The picture is of that scene.
  const colour = await peek
    .getByAltText("Scene 1, first version")
    .evaluate((img) => {
      const canvas = document.createElement("canvas")
      canvas.width = canvas.height = 1
      const c = canvas.getContext("2d")
      c.drawImage(img, 5, 5, 1, 1, 0, 0, 1, 1)
      return [...c.getImageData(0, 0, 1, 1).data]
    })
  expect(colour[0]).toBeGreaterThan(150)
  expect(colour[1]).toBeLessThan(90)
  for (const [w, h] of [
    [940, 620],
    [1280, 820],
  ]) {
    await size(w, h)
    await peek.scrollIntoViewIfNeeded()
    expect(
      await peek.evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBeLessThanOrEqual(0)
    for (const theme of ["dark", "light"]) {
      await setTheme(app, p, theme)
      await shot(`making-drawn-${theme}-${w}`)
    }
  }
  // It is there again after a reload, and gone when the work stops.
  await p.reload()
  await p.locator("aside").getByText("Orbit · Sample").first().click()
  await expect(peek).toContainText("3 of 3 scenes drawn")
  await button("Stop").click()
  await expect(peek).toHaveCount(0)
  console.log("Making test passed.")
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  // A turn that still runs would keep the app from closing.
  const { pid } = app.process()
  await Promise.race([
    app.close().catch(() => {}),
    new Promise((next) => setTimeout(next, 5000)),
  ])
  try {
    process.kill(pid, "SIGKILL")
  } catch {}
  rmSync(profile, { recursive: true, force: true })
}
