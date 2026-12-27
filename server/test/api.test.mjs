import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { test } from "node:test"
import { available, start } from "./service.mjs"

const sharp = createRequire(
  new URL("../../apps/desktop/package.json", import.meta.url)
)("sharp")

test(
  "The sharing service",
  { skip: !available() && "PHP isn’t installed", timeout: 60000 },
  async (t) => {
    const s = await start()
    t.after(() => s.stop())
    const call = async (action, { body, session, query, type } = {}) => {
      const response = await fetch(
        `${s.url}/api.php?${new URLSearchParams({ do: action, ...query })}`,
        {
          method: body ? "POST" : "GET",
          headers: {
            ...(body && { "Content-Type": type ?? "application/json" }),
            ...(session && { "X-Cast-Rapid-Session": session }),
          },
          body: body && JSON.stringify(body),
        }
      )
      return { status: response.status, ...(await response.json()) }
    }
    const enter = async (id, login) => {
      s.github.person = null
      s.github.error = "authorization_pending"
      const { id: handle, code } = await call("signin", { body: {} })
      assert.equal(code, "WDJB-MJHT")
      await new Promise((done) => setTimeout(done, 1100))
      assert.equal(
        (await call("check", { body: { id: handle } })).state,
        "waiting"
      )
      s.github.person = { id, login }
      // Asked too soon, the service doesn't bother GitHub.
      const asked = s.github.asked.length
      assert.equal(
        (await call("check", { body: { id: handle } })).state,
        "waiting"
      )
      assert.equal(s.github.asked.length, asked)
      await new Promise((done) => setTimeout(done, 1100))
      const reply = await call("check", { body: { id: handle } })
      assert.equal(reply.state, "done")
      assert.equal(
        (await call("check", { body: { id: handle } })).state,
        "expired"
      )
      return reply.session
    }
    const image = (background, more = (i) => i) =>
      more(
        sharp({ create: { width: 320, height: 180, channels: 3, background } })
      )
        .jpeg()
        .toBuffer()
        .then((b) => b.toString("base64"))
    const red = await image("red", (i) =>
      i.withExif({ IFD0: { Copyright: "SECRET-PLACE" } })
    )
    const source = (n) =>
      `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
    const style = (n, change) => ({
      source: source(n),
      title: "Paper <Fox>",
      summary: "Folded paper & warm light",
      detail: "Line one\nLine two <script>alert(1)</script>",
      links: ["https://example.com/a?b=1"],
      images: [red],
      agreed: true,
      ...change,
    })
    const files = () =>
      existsSync(join(s.data, "files"))
        ? readdirSync(join(s.data, "files"))
        : []

    const owner = await enter(1, "owner")
    const ann = await enter(2, "ann")
    const bob = await enter(3, "bob")

    await t.test("asks GitHub for no access and keeps no GitHub token", () => {
      const start = s.github.asked.find((a) => a.path === "/login/device/code")
      assert.deepEqual(start.body, { client_id: "test-client" })
      const stored = readFileSync(
        join(s.data, "shared-styles.sqlite"),
        "latin1"
      )
      assert.ok(!stored.includes("github-token"))
      assert.ok(!stored.includes(ann))
    })

    await t.test("refuses what isn’t allowed", async () => {
      const refused = async (status, action, options) =>
        assert.equal((await call(action, options)).status, status, action)
      await refused(401, "me")
      await refused(401, "share", { body: style(1) })
      await refused(401, "me", { session: "a".repeat(64) })
      await refused(403, "queue", { session: ann })
      await refused(415, "share", {
        session: ann,
        body: style(1),
        type: "text/plain",
      })
      for (const change of [
        { agreed: false },
        { title: "!!!" },
        { title: "x".repeat(49) },
        { summary: "" },
        { detail: "x".repeat(20001) },
        { links: ["javascript:alert(1)"] },
        { links: ["https://name:pass@example.com/"] },
        { images: [] },
        { images: Array(7).fill(red) },
        { images: [Buffer.from("<?php echo 1;").toString("base64")] },
        { clip: Buffer.from("x".repeat(200)).toString("base64") },
        { source: "../../etc" },
      ])
        await refused(400, "share", { session: ann, body: style(1, change) })
      assert.deepEqual((await call("me", { session: ann })).styles, [])
      assert.deepEqual(files(), [])
    })

    let first
    await t.test(
      "keeps a style private until the owner approves it",
      async () => {
        const { id } = await call("share", {
          session: ann,
          body: style(1, { detail: "Seen\u200b\u202e words\u{E0041}" }),
        })
        first = id
        assert.deepEqual((await call("list")).styles, [])
        const see = (session) => call("style", { session, query: { id } })
        assert.equal((await see()).status, 404)
        assert.equal((await see(bob)).status, 404)
        const mine = await see(ann)
        assert.equal(mine.detail, "Seen words")
        const picture = { id, version: mine.version, name: "0.jpg" }
        assert.equal((await call("file", { query: picture })).status, 404)
        assert.equal((await fetch(`${s.url}/?s=${id}`)).status, 404)
        const decide = (session, change) =>
          call("decide", {
            session,
            body: { id, version: mine.version, approve: true, ...change },
          })
        assert.equal((await decide(ann)).status, 403)
        // Changed after the owner opened it.
        const newer = await call("share", { session: ann, body: style(1) })
        assert.equal((await decide(owner)).status, 404)
        first = newer.id
        assert.equal(files().length, 1)
        const queue = (await call("queue", { session: owner })).styles
        assert.equal(queue.length, 1)
        assert.equal(
          (
            await call("decide", {
              session: owner,
              body: { id: first, version: mine.version, approve: true },
            })
          ).status,
          409
        )
        assert.equal(
          (
            await call("decide", {
              session: owner,
              body: { id: first, version: queue[0].version, approve: true },
            })
          ).id,
          first
        )
        const listed = (await call("list")).styles
        assert.equal(listed[0].author, "ann")
        assert.equal(listed[0].detail, undefined)
      }
    )

    await t.test("draws pictures again and serves parts of files", async () => {
      const { version } = await call("style", { query: { id: first } })
      const address = `${s.url}/api.php?${new URLSearchParams({ do: "file", id: first, version, name: "0.jpg" })}`
      const whole = Buffer.from(await (await fetch(address)).arrayBuffer())
      assert.ok(!whole.includes("SECRET-PLACE"))
      assert.equal((await sharp(whole).metadata()).width, 320)
      const part = await fetch(address, { headers: { Range: "bytes=2-5" } })
      assert.equal(part.status, 206)
      assert.deepEqual(
        Buffer.from(await part.arrayBuffer()),
        whole.subarray(2, 6)
      )
      for (const name of ["1.jpg", "../config.php", "clip.mp4"])
        assert.equal(
          (await fetch(address.replace("0.jpg", encodeURIComponent(name))))
            .status,
          404
        )
    })

    await t.test("shows safe public pages", async () => {
      const page = await (await fetch(`${s.url}/?s=${first}`)).text()
      assert.ok(page.includes("Paper &lt;Fox&gt;"))
      assert.ok(!page.includes("<script>"))
      const all = await (await fetch(`${s.url}/?search=%22%3E%3Cb%3E`)).text()
      assert.ok(all.includes("&quot;&gt;&lt;b&gt;"))
      assert.ok(
        (await (await fetch(`${s.url}/`)).text()).includes("/styles/" + first)
      )
    })

    await t.test("searches words as they are", async () => {
      const count = async (search) =>
        (await call("list", { query: { search } })).styles.length
      assert.equal(await count("fox paper"), 1)
      assert.equal(await count("@ann"), 1)
      assert.equal(await count("%"), 0)
      assert.equal(await count("_"), 0)
      assert.equal(await count("whale"), 0)
    })

    await t.test("keeps the address when an update is approved", async () => {
      const { id } = await call("share", {
        session: ann,
        body: style(1, { title: "Fox two" }),
      })
      assert.equal((await call("list")).styles[0].title, "Paper <Fox>")
      const [waiting] = (await call("queue", { session: owner })).styles
      const done = await call("decide", {
        session: owner,
        body: { id, version: waiting.version, approve: true },
      })
      assert.equal(done.id, first)
      const listed = (await call("list")).styles
      assert.deepEqual(
        listed.map((l) => [l.id, l.title]),
        [[first, "Fox two"]]
      )
      assert.equal(files().length, 1)
    })

    await t.test(
      "tells the author why, and lets only them withdraw",
      async () => {
        await call("share", { session: bob, body: style(2) })
        const [waiting] = (await call("queue", { session: owner })).styles
        await call("decide", {
          session: owner,
          body: {
            id: waiting.id,
            version: waiting.version,
            approve: false,
            note: "Too dark",
          },
        })
        const { styles } = await call("me", { session: bob })
        assert.deepEqual(
          [styles[0].status, styles[0].note],
          ["declined", "Too dark"]
        )
        assert.equal(
          (await call("withdraw", { session: bob, body: { id: first } }))
            .status,
          403
        )
        assert.equal(
          (await call("withdraw", { session: bob, body: { id: waiting.id } }))
            .done,
          true
        )
        assert.equal(files().length, 1)
      }
    )

    await t.test("stops someone from filling the queue", async () => {
      for (let n = 10; n < 20; n++)
        assert.equal(
          (await call("share", { session: bob, body: style(n) })).status,
          200
        )
      assert.equal(
        (await call("share", { session: bob, body: style(20) })).status,
        429
      )
    })

    await t.test("deletes everything with the account", async () => {
      await call("leave", { session: ann, body: {} })
      assert.equal((await call("me", { session: ann })).status, 401)
      assert.deepEqual((await call("list")).styles, [])
      await call("leave", { session: bob, body: {} })
      assert.deepEqual(files(), [])
      await call("signout", { session: owner, body: {} })
      assert.equal((await call("me", { session: owner })).status, 401)
    })

    await t.test("limits sign-in tries, and logs no errors", async () => {
      let status = 200
      for (let n = 0; n < 25 && status === 200; n++)
        status = (await call("signin", { body: {} })).status
      assert.equal(status, 429)
      assert.equal(statSync(join(s.data, "secret")).mode & 0o777, 0o600)
      assert.deepEqual(s.problems(), [])
    })
  }
)
