// Acts as a paired iPhone against the real app with the fake agent.
import { _electron as electron, expect } from "@playwright/test"
import {
  mkdtempSync,
  rmSync,
  statSync,
  readFileSync,
  existsSync,
  writeFileSync,
} from "node:fs"
import { request } from "node:https"
import { createHash, randomUUID } from "node:crypto"
import { hostname, homedir, tmpdir } from "node:os"
import { join } from "node:path"

delete process.env.ELECTRON_RUN_AS_NODE
const profile = mkdtempSync(join(tmpdir(), "chop-phone-"))
let app
let link, token
// With CHOP_FIXTURES set to a folder, keeps one real answer of each kind for the
// tests of the iPhone app, without anything about this Mac.
const kept = new Map()
function keep(method, path, status, body) {
  if (!process.env.CHOP_FIXTURES) return
  const url = new URL(path, "https://mac")
  const [first, second, third] = url.pathname.split("/").filter(Boolean)
  const kind =
    status >= 300
      ? "error-" + (body.code ?? status)
      : first === "call"
        ? "call-" + second
        : first === "changes"
          ? "changes" + (body.patch ? "-patch" : body.videos ? "" : "-state")
          : [method.toLowerCase(), first, third ?? (second && "one")]
              .filter(Boolean)
              .join("-")
  const text = JSON.stringify(body, null, 1)
    .replaceAll(hostname().replace(/\..*$/, ""), "Studio")
    .replaceAll(profile, "/profile")
    .replaceAll(homedir(), "/Users/someone")
    .replaceAll(token || "no token yet", "x".repeat(43))
    .replace(/"(\d+\.){3}\d+"/g, '"192.168.1.20"')
    .replace(/"token": "[^"]+"/, `"token": "${"x".repeat(43)}"`)
  if (text.length <= (kept.get(kind) ?? 0)) return
  kept.set(kind, text.length)
  writeFileSync(join(process.env.CHOP_FIXTURES, kind + ".json"), text + "\n")
}
function send(method, path, body, headers = {}, key = token) {
  return new Promise((resolve, reject) => {
    const data =
      body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body)
    const req = request(
      {
        host: "127.0.0.1",
        port: link.searchParams.get("port"),
        method,
        path,
        rejectUnauthorized: false,
        agent: false,
        headers: {
          ...(key && { authorization: "Bearer " + key }),
          ...(data && { "content-length": Buffer.byteLength(data) }),
          ...headers,
        },
      },
      async (res) => {
        const parts = []
        for await (const part of res) parts.push(part)
        const bytes = Buffer.concat(parts)
        const json = /json/.test(res.headers["content-type"])
        const body = json ? JSON.parse(bytes) : bytes
        if (json) keep(method, path, res.statusCode, body)
        resolve({ status: res.statusCode, headers: res.headers, body })
      }
    )
    req.on("socket", (socket) =>
      socket.on("secureConnect", () => {
        const print = createHash("sha256")
          .update(socket.getPeerCertificate().raw)
          .digest("hex")
        if (print !== link.searchParams.get("print"))
          reject(Error("The certificate isn’t the one in the code."))
      })
    )
    req.on("error", reject)
    req.end(data)
  })
}
const good = async (...args) => {
  const result = await send(...args)
  if (result.status >= 300)
    throw Error(args.slice(0, 2).join(" ") + ": " + JSON.stringify(result.body))
  return result.body
}
try {
  app = await electron.launch({
    cwd: import.meta.dirname,
    executablePath: process.env.CHOP_APP || (await import("electron")).default,
    args: [
      ...(process.env.CHOP_APP ? [] : ["."]),
      "--chop-test",
      "--user-data-dir=" + profile,
    ],
  })
  app
    .process()
    .stderr.on("data", (d) => /phone|Error/.test(d) && process.stderr.write(d))
  const page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  await page.getByRole("button", { name: "Skip setup" }).click()
  await page.locator(".entry").waitFor()
  const prefs = (...args) =>
    app.evaluate((_, args) => globalThis.testSettings(...args), args)
  const phone = async () => (await prefs()).state.phone
  const capture = async () => {
    if (!process.env.CHOP_SHOTS) return
    for (const theme of ["light", "dark"]) {
      await prefs("set", "theme", theme)
      await page.waitForTimeout(360)
      await prefs("capture")
    }
  }

  // Nothing listens until it is turned on.
  await page.getByTitle("Settings", { exact: true }).click()
  await expect.poll(async () => (await prefs())?.page).toBe("General")
  await prefs("select", "iPhone")
  await expect.poll(async () => (await prefs()).page).toBe("iPhone")
  expect((await phone()).enabled).toBe(false)
  expect(existsSync(join(profile, "phone", "key.pem"))).toBe(false)
  await prefs("set", "phone.enabled", "true")
  await expect
    .poll(async () => {
      const { link, problem } = await phone()
      return problem || link
    })
    .toContain("motionsmith://")
  link = new URL((await phone()).link)
  await capture()
  expect(statSync(join(profile, "phone", "key.pem")).mode & 0o77).toBe(0)

  // Only the code pairs, and only once.
  expect((await send("GET", "/changes")).status).toBe(401)
  expect((await send("POST", "/pair", { code: "wrong" })).status).toBe(403)
  const code = link.searchParams.get("code")
  const paired = await good("POST", "/pair", { code, name: "Test iPhone" })
  token = paired.token
  // Both halves say what they are before anything else happens.
  expect(paired.app.bridge).toBe(2)
  expect(paired.app.version).toBeTruthy()
  expect((await send("POST", "/pair", { code })).status).toBe(403)
  expect(
    (await send("GET", "/changes", undefined, {}, "x".repeat(43))).status
  ).toBe(401)
  expect(
    readFileSync(join(profile, "phone", "phone.json"), "utf8")
  ).not.toContain(token)
  await expect.poll(async () => (await phone()).devices.length).toBe(1)
  expect((await phone()).link).toBe("")
  await capture()

  let state = await good("GET", "/changes")
  expect(state.ready).toBe(true)
  expect(state.videos).toHaveLength(0)
  // A phone that is up to date waits, and hears about the next change.
  const next = send("GET", "/changes?since=" + state.revision)
  const picture = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
  )
  const { upload } = await good(
    "POST",
    "/uploads?name=..%2FLogo.png",
    picture,
    {
      "content-type": "image/png",
    }
  )
  const first = {
    text: "Hello from the phone",
    uploads: [upload],
    request: randomUUID(),
  }
  // The reply got lost twice. It is still one video.
  const [{ id }, twin] = await Promise.all([
    good("POST", "/videos", first),
    good("POST", "/videos", first),
  ])
  expect(twin.id).toBe(id)
  expect((await good("POST", "/videos", first)).id).toBe(id)
  expect((await next).body.videos).toHaveLength(1)
  const idle = () =>
    expect
      .poll(async () => (await good("GET", "/changes")).jobs[id] ?? null, {
        timeout: 15000,
      })
      .toBe(null)
  await idle()
  let video = await good("GET", "/videos/" + id)
  expect(video.messages.map((m) => m.role)).toEqual(["user", "assistant"])
  expect(video.messages[0].assets[0].name).toBe("Logo.png")
  // The Mac shows it without a restart, and can carry on from there.
  await page.getByText("Hello from the phone").first().click()
  await expect(page.locator(".chat")).toContainText("Hello from the phone")
  const second = { text: "And a second one", request: randomUUID() }
  await good("POST", `/videos/${id}/messages`, second)
  await idle()
  await good("POST", `/videos/${id}/messages`, second)
  await idle()
  expect((await good("GET", "/videos/" + id)).messages).toHaveLength(4)
  await expect(page.locator(".chat")).toContainText("And a second one")
  await page.locator(".entry").fill("Third, from the Mac")
  await page.locator(".entry").press("Enter")
  await expect
    .poll(async () => (await good("GET", "/videos/" + id)).messages.length, {
      timeout: 15000,
    })
    .toBe(6)
  video = await good("GET", "/videos/" + id)
  expect(video.messages[4].text).toBe("Third, from the Mac")

  // Permission requests reach the phone, and only the current one counts.
  await good("POST", `/videos/${id}/messages`, { text: "Permission test" })
  const job = async () => (await good("GET", "/changes")).jobs[id]
  await expect.poll(async () => (await job())?.requestId).toBeTruthy()
  expect((await job()).approval).toContain("example")
  expect(
    (
      await send("POST", `/videos/${id}/approve`, {
        requestId: "old",
        allow: true,
      })
    ).status
  ).toBe(409)
  await good("POST", `/videos/${id}/approve`, {
    requestId: (await job()).requestId,
    allow: true,
  })
  await idle()
  await good("POST", `/videos/${id}/messages`, { text: "Question test" })
  await expect.poll(async () => (await job())?.questions).toBeTruthy()
  // A waiting message comes back whole, with its files, before it is removed.
  const attached = (
    await good("POST", "/uploads?name=Later.png", picture, {
      "content-type": "image/png",
    })
  ).upload
  const later = {
    text: "And then this",
    uploads: [{ upload: attached, reference: true, note: "The colours" }],
    mode: "queue",
    request: randomUUID(),
  }
  await good("POST", `/videos/${id}/messages`, later)
  await good("POST", `/videos/${id}/messages`, later)
  expect((await job()).queued).toBe(1)
  const waiting = { id, index: 0, text: later.text }
  const { text: words, items } = await good("POST", "/call/queued", {
    ...waiting,
    change: "read",
  })
  expect(words).toBe(later.text)
  expect(items).toMatchObject([
    { name: "Later.png", reference: true, note: "The colours" },
  ])
  expect((await job()).queued).toBe(1)
  await good("POST", "/call/queued", { ...waiting, change: "remove" })
  expect(
    await good("POST", "/call/uploads", { tokens: [items[0].upload, "x"] })
  ).toEqual({ gone: ["x"] })
  await good("DELETE", "/uploads/" + items[0].upload)
  expect(
    (await good("POST", "/call/uploads", { tokens: [items[0].upload] })).gone
  ).toHaveLength(1)
  await good("POST", `/videos/${id}/approve`, {
    requestId: (await job()).requestId,
    allow: ["Pop"],
  })
  await idle()
  await good("POST", `/videos/${id}/messages`, { text: "Question test" })
  await expect
    .poll(async () => (await job())?.questions?.[0].question)
    .toBe("Which style?")
  await good("POST", `/videos/${id}/stop`, {})
  await idle()

  // A finished cut has a picture and can be fetched as a movie, in parts.
  await good("POST", `/videos/${id}/retry`, {})
  await expect.poll(async () => (await job())?.questions).toBeTruthy()
  await good("POST", `/videos/${id}/stop`, {})
  await idle()
  const made = (await good("POST", "/videos", { text: "Make a title" })).id
  await expect
    .poll(
      async () =>
        (await good("GET", "/changes")).videos.find((v) => v.id === made)?.cut,
      { timeout: 15000 }
    )
    .toBe(true)
  await expect
    .poll(async () => (await good("GET", "/changes")).jobs[made] ?? null)
    .toBe(null)
  const poster = await send("GET", `/videos/${made}/poster`)
  expect(poster.headers["content-type"]).toBe("image/jpeg")
  await good("POST", `/videos/${made}/movie`, {})
  // Asking again follows the one that is being made.
  expect((await good("POST", `/videos/${made}/movie`, {})).state).toBe(
    "following"
  )
  expect((await good("GET", "/changes")).exports[made].state).toMatch(
    /queued|preparing|rendering/
  )
  await good("POST", `/videos/${made}/stop`, {})
  await expect
    .poll(async () => (await good("GET", "/changes")).exports[made]?.state)
    .toBe("cancelled")
  await good("POST", `/videos/${made}/movie`, {})
  await expect
    .poll(async () => (await good("GET", "/videos/" + made)).movie, {
      timeout: 40000,
    })
    .toBeTruthy()
  const part = await send("GET", `/videos/${made}/movie`, undefined, {
    range: "bytes=4-7",
  })
  expect(part.status).toBe(206)
  expect(part.body.toString()).toBe("ftyp")
  // A phone gets the version it asked for or none, never an older one.
  // The small movie for playing on the phone, made without anyone exporting.
  let small
  await expect
    .poll(
      async () =>
        (small = await good("POST", "/call/preview", { id: made, wait: true }))
          .state,
      { timeout: 60000 }
    )
    .toBe("ready")
  expect(small.revision).toBe(
    (await good("POST", "/call/timeline", { id: made })).revision
  )
  const film = await send("GET", `/videos/${made}/preview?key=${small.key}`)
  expect(film.status).toBe(200)
  expect(film.headers.etag).toBe(`"${small.key}"`)
  expect(film.body.length).toBeGreaterThan(5000)
  expect(
    (await send("GET", `/videos/${made}/preview?key=${"0".repeat(64)}`)).status
  ).toBe(409)
  const { movie } = await good("GET", "/videos/" + made)
  expect((await good("GET", "/changes")).exports[made].state).toBe("ready")
  expect(
    (await send("GET", `/videos/${made}/movie?key=${movie}`)).headers.etag
  ).toBe(`"${movie}"`)
  expect(
    (await send("GET", `/videos/${made}/movie?key=${"0".repeat(64)}`)).status
  ).toBe(409)
  await good("POST", `/videos/${made}/movie`, {})
  await expect
    .poll(async () => (await good("GET", "/changes")).jobs[made] ?? null, {
      timeout: 3000,
    })
    .toBe(null)
  // The Mac's own last export is untouched.
  expect(await page.evaluate((id) => window.chop.lastExport(id), made)).toBe(
    null
  )

  // Everything the Mac window can do with a library, from the phone.
  const act = (name, body = {}) => good("POST", "/call/" + name, body)
  const refuse = async (name, body, words) => {
    const result = await send("POST", "/call/" + name, body)
    expect([400, 404, 409, 410]).toContain(result.status)
    if (words) expect(result.body.error).toContain(words)
  }
  const list = async () => (await good("GET", "/changes")).videos
  const find = async (id) => (await list()).find((v) => v.id === id)
  const quiet = (id) =>
    expect
      .poll(async () => (await good("GET", "/changes")).jobs[id] ?? null, {
        timeout: 15000,
      })
      .toBe(null)

  await act("createProject", { name: "Summer" })
  await refuse("createProject", { name: "Summer" }, "already")
  // A new title sends one row, not the whole library.
  const before = await good("GET", "/changes")
  await act("rename", { id: made, title: "Beach day" })
  const { videos, patch } = await good(
    "GET",
    `/changes?library=${before.library}&patch=1`
  )
  expect(videos).toBe(undefined)
  expect(patch).toMatchObject({
    videos: [{ id: made, title: "Beach day" }],
    removed: [],
  })
  await act("move", { id: made, project: "Summer" })
  expect(await find(made)).toMatchObject({
    title: "Beach day",
    project: "Summer",
  })
  await expect(page.locator("body")).toContainText("Beach day")
  await act("archive", { id: made, on: true })
  await expect.poll(async () => (await find(made)).archived).toBe(true)
  await act("archive", { id: made, on: false })
  await expect.poll(async () => (await find(made)).archived).toBe(false)
  await act("archiveProject", { name: "Summer", on: true })
  await expect
    .poll(async () => (await good("GET", "/changes")).archivedProjects)
    .toEqual(["Summer"])
  await act("archiveProject", { name: "Summer", on: false })

  // Media is shared with the Mac and comes back as the same bytes.
  const add = async (name) =>
    (
      await good("POST", "/uploads?name=" + name, picture, {
        "content-type": "image/png",
      })
    ).upload
  let { pools } = await act("addMedia", {
    project: "Summer",
    uploads: [await add("Sun.png")],
  })
  let pool = pools.find((p) => p.project === "Summer")
  const { media } = pool.items.find((a) => a.name === "Sun.png")
  expect(
    (await send("GET", `/media/pool/${pool.key}/${media}`)).body.equals(picture)
  ).toBe(true)
  await act("changeMedia", {
    project: "Summer",
    ids: [media],
    title: "Star.png",
  })
  await act("changeMedia", {
    project: "Summer",
    ids: [media],
    to: "",
    copy: true,
  })
  pools = (await act("media")).pools
  expect(pools.find((p) => !p.project).items[0].name).toBe("Star.png")
  await act("trashMedia", { project: "", media })

  // Styles, assets, media, moments and other videos travel with a message.
  const { styles } = await act("styles")
  const look = styles.find(
    (s) => s.builtin && !s.format && !s.shot && !s.effect
  )
  expect(
    (await send("GET", `/media/looks/${look.name}/preview.webp`)).status
  ).toBe(200)
  const own = await act("saveStyle", {
    style: { title: "Sunny days", detail: "Warm and slow", summary: "Warm" },
    uploads: [await add("Ref.png")],
  })
  await act("saveStyle", {
    style: { id: own.id, title: "Sunny nights", detail: "Cool and slow" },
  })
  const mine = (await act("styles")).styles.find((s) => s.id === own.id)
  // Saving over a version the phone never saw keeps both safe.
  const late = await send("POST", "/call/saveStyle", {
    style: { id: own.id, version: "old", title: "Late", detail: "Lost" },
  })
  expect([late.status, late.body.code]).toEqual([409, "conflict"])
  expect(mine).toMatchObject({
    displayName: "Sunny nights",
    detail: "Cool and slow",
  })
  expect(mine.assets).toHaveLength(1)
  const asset = await act("saveAsset", {
    asset: { name: "Fox", kind: "character", style: { name: look.name } },
    uploads: [await add("Fox.png")],
  })
  const saved = (await act("assets")).assets.find((a) => a.id === asset.id)
  expect(
    (
      await send(
        "GET",
        `/media/style-assets/${saved.id}/${saved.files[0].media}`
      )
    ).status
  ).toBe(200)
  const branch = await good("POST", `/videos/${made}/messages`, {
    text: "With everything",
    newThread: true,
    styles: [{ name: look.name }, { id: own.id }],
    assets: [asset.id],
    media: [{ key: pool.key, media, reference: true, note: "The mood" }],
    videos: [id],
    moments: [{ start: 1, end: 2, revision: (await find(made)).revision }],
  })
  await quiet(made)
  const thread = await good("GET", `/videos/${made}?thread=${branch.threadId}`)
  expect(thread.threads).toHaveLength(2)
  expect(thread.messages[0].assets.map((a) => a.name)).toEqual([
    look.name,
    "Sunny-days",
    "Fox",
    "Star.png",
    "Hello from the phone",
    "00:01.0 – 00:02.0",
  ])
  expect(thread.messages[0].assets[3]).toMatchObject({
    reference: true,
    note: "The mood",
  })
  await act("renameThread", {
    id: made,
    threadId: branch.threadId,
    title: "Try two",
  })
  expect((await good("GET", "/videos/" + made)).threads[1].title).toBe(
    "Try two"
  )
  await refuse("trashStyle", {})
  await act("trashAsset", { id: asset.id })
  await act("trashStyle", { id: own.id })
  expect(
    (await send("POST", "/videos", { text: "x", assets: [asset.id] })).status
  ).toBe(410)

  // The timeline and its undo, on a real cut.
  const sample = (await act("sample")).id
  const cut = () => act("timeline", { id: sample })
  let line = await cut()
  const title = line.clips.find((c) => c.text)
  const edit = async (change) =>
    act("edit", {
      id: sample,
      change: { revision: (await cut()).revision, ...change },
    })
  await edit({ ...title, text: "Moon" })
  expect((await cut()).clips.find((c) => c.text).text).toBe("Moon")
  await edit({
    action: "split",
    id: (await cut()).clips.find((c) => c.text).id,
    at: 2,
  })
  expect((await cut()).clips).toHaveLength(3)
  await edit({ action: "undo" })
  await edit({ action: "undo" })
  expect((await cut()).clips.find((c) => c.text).text).toBe("Orbit")
  await refuse("edit", { id: sample, change: { action: "undo" } })
  // One gesture that changes two clips is one step back.
  const fresh = await cut()
  const { timeline: moved } = await edit({
    action: "batch",
    changes: fresh.clips.map((c) => ({ ...c, duration: c.duration / 2 })),
  })
  expect(moved.clips.map((c) => c.duration)).toEqual(
    fresh.clips.map((c) => c.duration / 2)
  )
  expect(moved.revision).toBe((await cut()).revision)
  await edit({ action: "undo" })
  expect((await cut()).clips.map((c) => c.duration)).toEqual(
    fresh.clips.map((c) => c.duration)
  )
  const { footage } = await good("GET", "/videos/" + sample)
  await edit({ add: { assetId: footage[0].id, start: 6 } })
  expect((await find(sample)).duration).toBe(12)
  expect(
    (await act("peaks", { id: sample, media: footage[0].media })).peaks.length
  ).toBeGreaterThan(100)
  expect(
    (await act("subtitles", { id: sample, track: title.track, format: "srt" }))
      .text
  ).toContain("Orbit")
  for (const path of [
    "player.html",
    "index.html",
    "assets/" + footage[0].media,
  ])
    expect((await send("GET", `/media/${sample}/${path}`)).status).toBe(200)
  expect(
    (await send("GET", `/media/${sample}/conversation.jsonl`)).status
  ).toBe(404)
  const thumb = await send("GET", `/thumb/${sample}/${footage[0].media}`)
  expect(thumb.headers["content-type"]).toBe("image/jpeg")
  expect((await send("GET", `/thumb/${sample}/..%2Findex.html`)).status).toBe(
    404
  )
  const copy = (await act("variation", { id: sample })).id
  await act("trashVideo", { id: copy })
  expect(await find(copy)).toBe(undefined)

  // Settings follow the Mac. Permissions and keys can't be reached.
  await act("setAgent", { provider: "claude" })
  const agent = async () => (await good("GET", "/changes")).agent
  await expect.poll(async () => (await agent()).provider).toBe("claude")
  await act("setAgent", { model: (await agent()).choices[0] })
  await expect
    .poll(async () => (await agent()).slug)
    .toBe((await agent()).choices[0])
  await refuse("setAgent", { model: "made-up" }, "available")
  const { permissions } = await agent()
  await act("setAgent", { permissions: "full" })
  expect((await agent()).permissions).toBe(permissions)
  for (const name of ["save", "openTerminal", "connections", "constructor"])
    expect((await send("POST", "/call/" + name, {})).status).toBe(404)
  // The model shown for a thread is the one that answers in it.
  const shown = (await good("GET", "/videos/" + id)).agent
  expect(shown.provider).toBe("codex")
  const mismatch = await send("POST", `/videos/${id}/messages`, {
    text: "Wrong model",
    agent: { provider: "claude", slug: "opus" },
  })
  expect([mismatch.status, mismatch.body.code]).toEqual([409, "agent"])
  const signedIn = await act("signedIn")
  for (const key of ["codex", "claude"])
    expect(["in", "out", "unknown"]).toContain(signedIn[key])
  await refuse("storage", { action: "clear", ids: "a,b" }, "Choose")
  await act("settings")
  await act("voices")
  const audio = await act("voiceModels")
  expect(audio.models.length).toBeGreaterThan(3)
  expect(audio.services.length).toBeGreaterThan(2)
  await refuse("voiceModel", { id: audio.services[0].id, model: "", key: "k" })
  // Without the hearing model it says where to get it. The sample has no words.
  await refuse("transcript", { id: sample, media: footage[0].media })
  await refuse("transcript", { id: sample, media: "nope" })
  await act("trashProject", { name: "Summer" })

  // Bad requests are refused without upsetting anything.
  expect((await send("GET", "/videos/../../etc")).status).toBe(404)
  expect((await send("POST", "/videos", { text: " " })).status).toBe(400)
  expect(
    (await send("POST", "/videos", { text: "x", project: "Nope" })).status
  ).toBe(404)
  expect(
    (await send("POST", "/videos", { text: "x", uploads: ["nope"] })).status
  ).toBe(410)
  expect(
    (
      await send("POST", `/videos/${id}/approve`, {
        requestId: "old",
        allow: true,
      })
    ).status
  ).toBe(409)
  expect((await send("POST", `/videos/${id}/movie`, {})).status).toBe(409)

  // Disconnecting takes effect at once.
  await prefs("set", "phone.forget", (await phone()).devices[0].id)
  await expect.poll(async () => (await phone()).devices.length).toBe(0)
  await page.waitForTimeout(300)
  expect((await send("GET", "/changes")).status).toBe(401)
  await prefs("set", "phone.enabled", "false")
  await expect.poll(async () => (await phone()).enabled).toBe(false)
  await expect(send("GET", "/changes")).rejects.toThrow()
  console.log("Phone checks passed")
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true })
}
