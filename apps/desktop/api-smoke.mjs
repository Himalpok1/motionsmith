// Runs the whole app against a local model server: connect to it, choose a
// model, approve a command, and check the edit that comes back.
import { setTheme } from "./theme-smoke.mjs"
import { _electron as electron, expect } from "@playwright/test"
import { mkdtempSync, readdirSync, rmSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"
import { tmpdir } from "node:os"

delete process.env.ELECTRON_RUN_AS_NODE
const profile = mkdtempSync(join(tmpdir(), "chop-api-"))
const requests = []
const cut = `<!doctype html><html><head><style>#root{position:relative;width:1280px;height:720px;background:#e63322}h1{font:900 200px Inter;color:#fff}</style></head><body><div id="root" data-composition-id="root" data-width="1280" data-height="720" data-start="0" data-duration="2"><h1 id="title" class="clip" data-start="0" data-duration="2" data-track-index="0">Made locally</h1></div></body></html>`
const look = readFileSync(
  join(import.meta.dirname, "kit/looks/SoftClay/example.html"),
  "utf8"
)
const libraries = readdirSync(join(import.meta.dirname, "kit/lib")).filter(
  (name) => name.endsWith(".js")
)
const server = createServer(async (req, res) => {
  let body = ""
  for await (const chunk of req) body += chunk
  body = body && JSON.parse(body)
  requests.push({ url: req.url, key: req.headers.authorization, body })
  res.setHeader("content-type", "application/json")
  if (req.headers.authorization !== "Bearer smoke-key")
    return res.writeHead(401).end("{}")
  if (req.url === "/v1/models")
    return res.end(
      JSON.stringify({ data: [{ id: "maker/studio-7b" }, { id: "tiny-1b" }] })
    )
  if (req.url !== "/v1/chat/completions") return res.writeHead(404).end("{}")
  const tools = (body.tools ?? []).map((t) => t.function.name)
  const latest = body.messages.findLastIndex((m) => m.role === "user")
  const done = body.messages
    .slice(latest)
    .filter((m) => m.role === "tool").length
  const threeD = JSON.stringify(body.messages[latest]).includes("Make it 3D")
  let content = "red",
    call
  if (tools.includes("save_word"))
    call = [
      "save_word",
      {
        word: JSON.stringify(body.messages).match(/with the word \\"(\w+)/)[1],
      },
    ]
  else if (threeD && tools.includes("copy_file")) {
    // Use the 3D look from the studio kit, the way the playbook describes.
    const [, kit] = JSON.stringify(body.messages).match(
      /studio kit is available at (.*?)\/ \(read only/
    )
    if (done < libraries.length)
      call = [
        "copy_file",
        {
          from: kit + "/lib/" + libraries[done],
          to: "edit/lib/" + libraries[done],
        },
      ]
    else if (done === libraries.length)
      call = ["write_file", { path: "index.html", content: look }]
    else content = "It is 3D now."
  } else if (tools.includes("write_file")) {
    if (!done) call = ["write_file", { path: "index.html", content: cut }]
    else if (done === 1)
      call = ["run_command", { program: "ffprobe", arguments: ["-version"] }]
    else content = "Your title card is ready."
  }
  const send = (delta, finish_reason = null) =>
    res.write(
      "data: " +
        JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) +
        "\n\n"
    )
  res.setHeader("content-type", "text/event-stream")
  if (call)
    send({
      tool_calls: [
        {
          index: 0,
          id: "c" + requests.length,
          type: "function",
          function: { name: call[0], arguments: JSON.stringify(call[1]) },
        },
      ],
    })
  else send({ role: "assistant", content })
  send({}, call ? "tool_calls" : "stop")
  res.end("data: [DONE]\n\n")
})
await new Promise((done) => server.listen(0, "127.0.0.1", done))
const address = "127.0.0.1:" + server.address().port
const app = await electron.launch({
  cwd: import.meta.dirname,
  executablePath: process.env.CHOP_APP || (await import("electron")).default,
  args: [
    ...(process.env.CHOP_APP ? [] : ["."]),
    "--chop-test",
    "--user-data-dir=" + profile,
  ],
})
const p = await app.firstWindow()
const shot = async (name) => {
  if (!process.env.CHOP_SHOTS) return
  await p.waitForTimeout(400)
  await p.screenshot({
    path: join(process.env.CHOP_SHOTS, name + ".png"),
    scale: "css",
  })
}
const button = (name) => p.getByRole("button", { name, exact: true })
const errors = []
try {
  p.setDefaultTimeout(5000)
  p.on("pageerror", (error) => errors.push(error))
  await app.evaluate(({ BrowserWindow, Menu }) => {
    const [window] = BrowserWindow.getAllWindows()
    window.setSize(940, 620)
    window.webContents.focus()
    Menu.prototype.popup = function ({ callback }) {
      this.items.find((item) => item.id === globalThis.menuPick)?.click()
      callback?.()
    }
  })
  await button("Set up Motionsmith").press("Enter")
  await button("Local or custom API").click()
  await expect(p.locator(".connections")).toBeVisible()
  await expect(button("Continue for now")).toBeVisible()
  await shot("api-empty")
  await app.evaluate(() => (globalThis.menuPick = "other"))
  await button("Add connection").press("Enter")
  await expect(p.getByLabel("Server address")).toBeFocused()
  await p.keyboard.type(address)
  await p.getByLabel("Name", { exact: true }).fill("Studio Mac")
  await p.keyboard.press("Enter")
  await expect(p.getByRole("alert")).toContainText("refused the API key")
  await shot("api-refused")
  await p.getByLabel("API key").fill("smoke-key")
  await p.keyboard.press("Enter")
  await expect(p.getByRole("checkbox")).toHaveCount(2)
  await button("Test maker/studio-7b").click()
  await expect(p.getByText("Works for editing")).toBeVisible()
  await p.getByRole("checkbox", { name: /tiny-1b/ }).uncheck()
  for (const theme of ["dark", "light"]) {
    await setTheme(app, p, theme)
    await button("Save connection").scrollIntoViewIfNeeded()
    await shot("api-models-" + theme)
  }
  await button("Save connection").click()
  await expect(p.locator(".connection").first()).toContainText("Studio Mac")
  await expect(p.locator(".connection").first()).toContainText("studio-7b")
  await shot("api-saved")
  // The page can never read a key back.
  const listed = await p.evaluate(() => window.chop.connections())
  expect(listed).toHaveLength(1)
  expect(JSON.stringify(listed)).not.toContain("smoke-key")
  expect(readFileSync(join(profile, "connections.json"), "utf8")).not.toContain(
    "smoke-key"
  )
  await button("Start editing").press("Enter")
  await expect(p.locator(".entry")).toBeFocused()
  await expect(p.locator(".agent-controls")).toContainText("studio-7b")
  await p.keyboard.type("Make a title card")
  await p.keyboard.press("Enter")
  await expect(p.getByText("ffprobe -version")).toBeVisible({ timeout: 15000 })
  await shot("api-approval")
  await p.getByRole("button", { name: /^Allow( once)?$/ }).click()
  await expect(p.getByText("Your title card is ready.")).toBeVisible({
    timeout: 15000,
  })
  const film = p.frameLocator(".composition").frameLocator("iframe")
  await expect(film.locator("#title")).toHaveText("Made locally")
  // The preview has the fonts that export embeds.
  await expect
    .poll(() =>
      film
        .locator("#title")
        .evaluate(() =>
          [...document.fonts].some(
            (font) =>
              /Inter/.test(font.family) &&
              font.weight === "900" &&
              font.status === "loaded"
          )
        )
    )
    .toBe(true)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1340, 860)
  )
  await shot("api-edited")
  await p.locator(".entry").click()
  await p.keyboard.type("Make it 3D")
  await p.keyboard.press("Enter")
  await expect(p.getByText("It is 3D now.")).toBeVisible({ timeout: 20000 })
  await expect(film.locator("canvas").first()).toBeAttached()
  // Move past the entrances so every shape is on screen.
  const timeline = p.getByRole("slider", { name: "Video timeline" })
  await expect
    .poll(async () => {
      // The player can still be loading the new cut.
      await timeline.press("End")
      return timeline.getAttribute("aria-valuenow")
    })
    .toBe("4")
  // Modules, import maps and WebGL work in the preview, not only on export.
  await expect
    .poll(
      () =>
        film
          .locator("canvas")
          .first()
          .evaluate((canvas) => {
            const copy = document.createElement("canvas")
            copy.width = copy.height = 32
            const context = copy.getContext("2d")
            context.drawImage(canvas, 0, 0, 32, 32)
            const { data } = context.getImageData(0, 0, 32, 32)
            const colors = new Set()
            for (let i = 0; i < data.length; i += 4)
              colors.add(data.slice(i, i + 4).join())
            return colors.size
          })
          .catch(() => 0),
      { timeout: 15000 }
    )
    .toBeGreaterThan(20)
  await shot("api-3d")
  expect(requests.every((r) => r.body === "" || r.body.model)).toBe(true)
  // Removing the connection never moves the chat to another server.
  await p.evaluate(async () => {
    const [connection] = await window.chop.connections()
    await window.chop.connections("remove", connection.id)
    window.dispatchEvent(new Event("connections-changed"))
  })
  await expect(p.locator(".agent-controls")).toContainText("removed")
  expect(errors).toEqual([])
  console.log(
    "Passed connecting to a server, testing a model, approvals, an edit and a 3D look"
  )
} catch (error) {
  await shot("api-failure")
  throw error
} finally {
  await app.close()
  server.closeAllConnections()
  server.close()
  rmSync(profile, { recursive: true, force: true })
}
