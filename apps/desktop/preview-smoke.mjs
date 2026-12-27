import { _electron as electron, expect } from "@playwright/test"
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { tmpdir } from "node:os"
import effects from "./effects.cjs"
import shots from "./shots.cjs"

// Agents can split a cut into local styles, scripts and SVGs. Exports load
// them, so the preview has to as well. CHOP_CUT checks a copy of a real cut.
delete process.env.ELECTRON_RUN_AS_NODE
const profile = mkdtempSync(join(tmpdir(), "chop-preview-"))
const app = await electron.launch({
  cwd: import.meta.dirname,
  executablePath: process.env.CHOP_APP || (await import("electron")).default,
  args: [
    ...(process.env.CHOP_APP ? [] : ["."]),
    "--chop-test",
    "--user-data-dir=" + profile,
  ],
})
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(8000)
  await p.getByRole("button", { name: "Open sample project" }).click()
  await expect(p.getByTitle("Composition preview")).toBeVisible()
  const page = readdirSync(profile, { recursive: true }).find(
    (file) =>
      file.endsWith("index.html") &&
      /\bdata-composition-id=/.test(readFileSync(join(profile, file), "utf8"))
  )
  const dir = dirname(join(profile, page))
  const real = process.env.CHOP_CUT
  const sample = readFileSync(join(dir, "index.html"))
  if (real) {
    cpSync(join(real, "edit"), join(dir, "edit"), { recursive: true })
    cpSync(join(real, "index.html"), join(dir, "index.html"))
  } else {
    mkdirSync(join(dir, "edit"), { recursive: true })
    const write = (name, text) => writeFileSync(join(dir, name), text)
    write("edit/look.css", "#title{position:absolute;color:rgb(1, 2, 3)}")
    write("edit/motion.js", 'document.body.dataset.linked = "yes"')
    write(
      "edit/mark.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"/>'
    )
    write("edit/secret.json", "{}")
    write(
      "index.html",
      `<!doctype html><html><head><link rel="stylesheet" href="edit/look.css"></head><body>
<div id="stage" data-composition-id="stage" data-start="0" data-width="1920" data-height="1080" data-duration="3">
<div id="title" class="clip" data-start="0" data-duration="3" data-track-index="0">Linked</div>
<img id="mark" src="edit/mark.svg"></div><script src="edit/motion.js"></script></body></html>`
    )
  }
  await p.reload()
  await p.locator("aside").getByText("Orbit · Sample").first().click()
  const find = () =>
    p.frames().find((f) => /^chop:.*\/index\.html/.test(f.url()))
  // An edit or a reload swaps the frame, and an old one can go away while it is
  // being asked. Ask the frame that is there now, and again if it went.
  const inCut = (ask, arg) =>
    Promise.resolve(find()?.evaluate(ask, arg)).catch(() => undefined)
  await expect.poll(() => inCut(() => document.readyState)).toBe("complete")
  const cut = find()
  const broken = () =>
    inCut(() => ({
      images: [...document.images]
        .filter((i) => !i.complete || !i.naturalWidth)
        .map((i) => i.src),
      sheets: [...document.querySelectorAll("link[rel=stylesheet]")]
        .filter((l) => !l.sheet)
        .map((l) => l.href),
    }))
  await expect.poll(broken).toEqual({ images: [], sheets: [] })
  await expect(p.getByText(/Couldn’t play/)).toHaveCount(0)
  if (!real) {
    await expect(cut.locator("#title")).toHaveCSS("color", "rgb(1, 2, 3)")
    await expect(cut.locator("body")).toHaveAttribute("data-linked", "yes")
    await expect(cut.locator("#mark")).toHaveJSProperty("naturalWidth", 24)
    // Other files stay private, and the cut still can't reach the network.
    const id = new URL(cut.url()).hostname
    const status = (name) =>
      app.evaluate(
        async ({ net }, url) => (await net.fetch(url)).status,
        `chop://${id}/${name}`
      )
    expect(await status("edit/look.css")).toBe(200)
    for (const name of ["edit/secret.json", "video.json", "conversation.jsonl"])
      expect(await status(name)).toBe(404)
    expect(
      await cut.evaluate(() =>
        fetch("https://example.com").then(
          () => "reached",
          () => "blocked"
        )
      )
    ).toBe("blocked")
  }
  if (process.env.CHOP_SHOTS) {
    if (real) {
      const box = await p.getByRole("slider").first().boundingBox()
      await p.mouse.click(box.x + box.width * 0.12, box.y + box.height / 2)
    }
    await p.waitForTimeout(800)
    await p.screenshot({
      path: join(process.env.CHOP_SHOTS, "linked-files.png"),
      scale: "css",
    })
  }
  if (!real) {
    // An effect finds the subject, draws on seek and moves the footage.
    writeFileSync(join(dir, "index.html"), sample)
    await effects.add(dir, { name: "BehindWord", at: 0, text: "MOON" })
    await effects.add(dir, { name: "PunchIn", at: 0, text: "Look" })
    await p.reload()
    await p.locator("aside").getByText("Orbit · Sample").first().click()
    await expect.poll(() => Boolean(find())).toBe(true)
    await expect
      .poll(() =>
        inCut(() => ({
          drawn: [...document.querySelectorAll("[data-effect]")].every(
            (el) => el.shadowRoot?.childElementCount > 1
          ),
          cutouts: window.fxTracks?.length,
          words: document.querySelector("[data-effect=BehindWord]")
            ?.textContent,
        }))
      )
      .toEqual({ drawn: true, cutouts: 1, words: "MOON" })
    const box = await p.getByRole("slider").first().boundingBox()
    await p.mouse.click(box.x + box.width * 0.12, box.y + box.height / 2)
    await expect
      .poll(() =>
        inCut(() => document.querySelector("video").style.transform !== "")
      )
      .toBe(true)
    if (process.env.CHOP_SHOTS)
      await p.screenshot({
        path: join(process.env.CHOP_SHOTS, "effects-preview.png"),
        scale: "css",
      })
    // Ready-made shots draw themselves and follow the playhead.
    writeFileSync(
      join(dir, "index.html"),
      `<!doctype html><html><body style="margin:0"><div id="stage" data-composition-id="stage" data-start="0" data-width="1920" data-height="1080" data-duration="0">\n</div></body></html>`
    )
    await shots.add(dir, { name: "BigCount", text: "84%|of orders" })
    await shots.add(dir, { name: "EndCard", text: "Northwind" })
    await p.reload()
    await p.locator("aside").getByText("Orbit · Sample").first().click()
    await expect.poll(() => Boolean(find())).toBe(true)
    const drawn = async () =>
      (await inCut(() =>
        [...document.querySelectorAll("[data-shot]")].map((el) =>
          [...(el.shadowRoot?.querySelectorAll("div") ?? [])]
            .filter((part) => !part.childElementCount)
            .map((part) => part.textContent)
            .join(" ")
            .trim()
        )
      )) ?? []
    await expect.poll(async () => (await drawn()).length).toBe(2)
    const bar = await p.getByRole("slider").first().boundingBox()
    await p.mouse.click(bar.x + bar.width * 0.4, bar.y + bar.height / 2)
    await expect.poll(async () => (await drawn())[0]).toContain("84%")
    if (process.env.CHOP_SHOTS)
      await p.screenshot({
        path: join(process.env.CHOP_SHOTS, "shots-preview.png"),
        scale: "css",
      })
    // The timeline keeps the lines of a shot apart, touched or edited.
    // The app locks a cut it didn't write. An edit and its undo take it in.
    await p.evaluate(async (id) => {
      const { timeline } = window.chop
      const { preview } = await timeline(id, {
        revision: (await timeline(id)).revision,
        add: { start: 0 },
      })
      await timeline(id, { revision: preview.revision, action: "undo" })
    }, new URL(find().url()).hostname)
    await p.reload()
    await p.locator("aside").getByText("Orbit · Sample").first().click()
    await expect.poll(() => Boolean(find())).toBe(true)
    await p.keyboard.press("Meta+Shift+e")
    await p.locator(".track-clip", { hasText: "84%" }).click()
    const words = p.getByLabel("Text", { exact: true })
    await expect(words).toHaveValue("84%\nof orders")
    if (process.env.CHOP_SHOTS)
      await p.screenshot({
        path: join(process.env.CHOP_SHOTS, "shot-lines.png"),
        scale: "css",
      })
    await words.focus()
    await p.locator(".clip-fields h3").first().click()
    const saved = () => readFileSync(join(dir, "index.html"), "utf8")
    expect(saved()).toContain(">84%\nof orders<")
    await words.fill("91%\nof orders")
    await words.press("Enter")
    await expect.poll(saved).toContain(">91%\nof orders<")
    await expect(words).toHaveValue("91%\nof orders")
    await expect
      .poll(async () => (await drawn())[0])
      .toMatch(/^91%\s+of orders$/)
  }
  console.log(
    "Passed previews with linked styles, scripts, SVGs, effects and shots"
  )
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true })
}
