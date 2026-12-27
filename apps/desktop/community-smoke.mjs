import { _electron as electron, expect } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { available, start } from "../../server/test/service.mjs"
import { setTheme } from "./theme-smoke.mjs"

// Sign in, share a style, approve it, add it as someone else and take it back.
// The real service runs beside the app, with a pretend GitHub. Nothing leaves
// this Mac.
if (!available()) {
  console.log("Skipped: sharing needs PHP. See server/README.md.")
  process.exit(0)
}
delete process.env.ELECTRON_RUN_AS_NODE
const shots = process.env.CHOP_SHOTS
const profile = mkdtempSync(join(tmpdir(), "chop-community-"))
const service = await start({ admins: [1] })
const make = (...args) =>
  execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", ...args])
make(
  "-i",
  "testsrc2=size=1920x1080:duration=9",
  "-pix_fmt",
  "yuv420p",
  join(profile, "a.mp4")
)
make("-i", "mandelbrot=size=1600x900", "-frames:v", "1", join(profile, "a.png"))
let app, page_
try {
  app = await electron.launch({
    cwd: import.meta.dirname,
    executablePath: process.env.CHOP_APP || (await import("electron")).default,
    env: { ...process.env, CHOP_COMMUNITY_URL: service.url },
    args: [
      ...(process.env.CHOP_APP ? [] : ["."]),
      "--chop-test",
      "--user-data-dir=" + profile,
    ],
  })
  const p = await app.firstWindow()
  page_ = p
  p.setDefaultTimeout(10000)
  const problems = []
  p.on("pageerror", (e) => problems.push(String(e)))
  p.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Error occurred in handler"))
      problems.push(m.text())
  })
  await app.evaluate(({ ipcMain, safeStorage }) => {
    // A test must not ask for the person's Keychain.
    safeStorage.isAsyncEncryptionAvailable = async () => true
    safeStorage.encryptStringAsync = async (text) =>
      Buffer.from([...Buffer.from(text)].map((n) => n ^ 90))
    safeStorage.decryptStringAsync = async (sealed) => ({
      result: Buffer.from([...sealed].map((n) => n ^ 90)).toString(),
    })
    ipcMain.removeHandler("chop:menu")
    ipcMain.handle("chop:menu", (_, items) => {
      globalThis.menu = items
      return globalThis.pick
    })
    ipcMain.removeHandler("chop:openLink")
    ipcMain.handle("chop:openLink", (_, href) => {
      globalThis.opened = href
      return true
    })
  })
  const pick = (id) => app.evaluate((_, id) => void (globalThis.pick = id), id)
  const page = p.locator(".style-browser")
  const button = (name, within = page) =>
    within.getByRole("button", { name, exact: true })
  const section = (name) => page.getByRole("region", { name, exact: true })
  const size = (w, h) =>
    app.evaluate(
      ({ BrowserWindow }, [w, h]) =>
        BrowserWindow.getAllWindows()[0].setSize(w, h),
      [w, h]
    )
  const everywhere = async (name, area) => {
    for (const theme of shots ? ["dark", "light"] : ["light"]) {
      await setTheme(app, p, theme)
      for (const [w, h] of [
        [940, 620],
        [1280, 820],
      ]) {
        await size(w, h)
        await expect
          .poll(() => area.evaluate((el) => el.scrollWidth - el.clientWidth))
          .toBeLessThanOrEqual(0)
        if (!shots) continue
        mkdirSync(shots, { recursive: true })
        await p.waitForTimeout(400)
        await p.screenshot({ path: join(shots, `${name}-${theme}-${w}.png`) })
      }
    }
  }
  const signIn = async (id, login, within = page) => {
    service.github.person = null
    service.github.error = "authorization_pending"
    await button("Sign in with GitHub", within).click()
    await expect(within.getByLabel("Sign-in code")).toHaveText("WDJB-MJHT")
    await button("Copy code and open GitHub", within).click()
    await expect
      .poll(() => app.evaluate(() => globalThis.opened))
      .toBe("https://github.com/login/device")
    expect(await p.evaluate(() => globalThis.copied)).toBe("WDJB-MJHT")
    return () => (service.github.person = { id, login })
  }

  // A style of one's own, with a picture, a film and a file that stays here.
  const bytes = (name) => [...readFileSync(join(profile, name))]
  await p.evaluate(
    async ([png, mp4]) => {
      const file = (data, name, type) =>
        new File([new Uint8Array(data)], name, { type })
      const asset = (id, name, mime) => ({
        id,
        name,
        mime,
        reference: true,
        note: "",
      })
      const ids = [0, 1, 2].map(() => crypto.randomUUID())
      await window.chop.saveStyle(
        {
          name: "Paper-Fox",
          displayName: "Paper Fox",
          summary: "Folded paper and warm light",
          detail: "Fold every shape.\nKeep the light warm.",
          links: ["https://example.com/fox"],
          cover: ids[0],
          assets: [
            asset(ids[0], "fox.png", "image/png"),
            asset(ids[1], "fox.mp4", "video/mp4"),
            asset(ids[2], "private.txt", "text/plain"),
          ],
        },
        {
          [ids[0]]: file(png, "fox.png", "image/png"),
          [ids[1]]: file(mp4, "fox.mp4", "video/mp4"),
          [ids[2]]: file([1, 2, 3], "private.txt", "text/plain"),
        }
      )
    },
    [bytes("a.png"), bytes("a.mp4")]
  )
  await p.reload()
  await button("Open sample project", p).click()
  await p
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: "Style library", exact: true })
    .click()
  // Never touch the person's own clipboard.
  await p.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      globalThis.copied = text
    }
  })
  // Nothing is asked of the service before someone opens Shared.
  expect(service.github.asked).toEqual([])
  await button("Shared").click()
  await expect(page).toContainText("No one has shared a style yet")
  await everywhere("shared-empty", page)

  // Sharing from the style's own menu asks to sign in first.
  await button("My styles").click()
  await pick("share")
  await button("Actions for style Paper Fox").click()
  const form = p.getByRole("region", { name: "Share style" })
  await expect(form).toContainText("Your GitHub name appears")
  const enter = await signIn(1, "owner", form)
  await everywhere("share-code", form)
  enter()
  await expect(form.getByLabel("Name", { exact: true })).toHaveValue(
    "Paper Fox"
  )
  await expect(form.locator("video")).toBeVisible({ timeout: 30000 })
  await expect(form).toContainText("1 other file in this style isn’t shared.")
  await everywhere("share-form", form)
  const send = button("Send for review", form)
  // It can't go without the promise.
  await send.click()
  await expect(form).toBeVisible()
  await form.getByLabel("Description").fill("Folded paper, warm light")
  await form.getByLabel(/I made this/).check()
  await send.click()
  await expect(form).toBeHidden({ timeout: 20000 })
  await expect(section("Shared by you")).toContainText("Waiting for review")
  await expect(section("From everyone")).toBeHidden()

  // The owner reads all of it, then approves.
  await section("To review").locator(".style-tile").click()
  await expect(page).toContainText("Keep the light warm.")
  await expect(page).not.toContainText("private.txt")
  await everywhere("shared-review", page)
  await button("Approve").click()
  await expect(section("From everyone")).toContainText("by owner")
  await expect(section("To review")).toBeHidden()
  await everywhere("shared-list", page)

  // Signed out, a style can still be found and added.
  await pick("out")
  await button("Account actions").click()
  await expect(button("Sign in to share")).toBeVisible()
  const search = page
    .getByRole("searchbox")
    .or(page.getByRole("textbox"))
    .first()
  await search.fill("whale")
  await expect(page).toContainText("No shared styles match that.")
  await search.fill("fox")
  await section("Results").locator(".style-tile").click()
  await expect(page).toContainText("Fold every shape.")
  await button("Add to My styles").click()
  await expect(page.locator('[data-saved="true"]')).toContainText("Paper Fox")
  const copy = await p.evaluate(async () =>
    (await window.chop.styles()).find((s) => s.community)
  )
  expect(copy.name).toBe("Paper-Fox-2")
  expect(copy.community.author).toBe("owner")
  expect(copy.detail).toBe("Fold every shape.\nKeep the light warm.")
  expect(copy.assets.map((a) => a.mime).sort()).toEqual([
    "image/jpeg",
    "video/mp4",
  ])
  expect(copy.originVideo).toBeUndefined()
  const film = copy.assets.find((a) => a.mime === "video/mp4")
  expect(film.duration).toBeGreaterThan(5)
  expect(film.duration).toBeLessThan(6.5)
  expect(film.hasAudio).toBeFalsy()
  await button("Shared").click()
  await section("From everyone").locator(".style-tile").click()
  await expect(button("In My styles")).toBeDisabled()
  await p.keyboard.press("Escape")
  await expect(section("From everyone")).toBeVisible()

  // Stopping a sign-in leaves the page as it was.
  await button("Sign in to share").click()
  await signIn(2, "ann")
  await button("Cancel").click()
  await expect(button("Sign in with GitHub")).toBeEnabled()
  // The owner takes it back.
  ;(await signIn(1, "owner"))()
  await expect(page).toContainText("Signed in as owner")
  await section("Shared by you").locator(".style-tile").click()
  await button("Stop sharing").click()
  await button("Remove").click()
  await expect(page).toContainText("No one has shared a style yet")

  // The session is sealed on disk, and is gone after leaving.
  const file = join(profile, "community.json")
  expect(readFileSync(file, "utf8")).not.toMatch(/[a-f0-9]{64}/)
  await pick("leave")
  await button("Account actions").click()
  await button("Delete account").click()
  await expect(button("Sign in to share")).toBeVisible()
  expect(() => readFileSync(file)).toThrow()

  // Without the service the page says so, and the rest keeps working.
  service.stop()
  await button("Overview").click()
  await button("Shared").click()
  await expect(page.getByRole("alert")).toContainText(
    "Couldn’t reach castrapid.com"
  )
  await everywhere("shared-offline", page)
  await button("Motion looks").click()
  await expect(page.locator(".style-card").first()).toBeVisible()
  expect(problems).toEqual([])
  console.log("Sharing works")
} catch (error) {
  if (shots) await page_?.screenshot({ path: join(shots, "failed.png") })
  throw error
} finally {
  await app?.close()
  service.stop()
  rmSync(profile, { recursive: true, force: true })
}
