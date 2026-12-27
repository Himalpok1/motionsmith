// Styles that people share on castrapid.com. Nothing is contacted until
// someone opens Styles → Shared. The session is sealed with the Mac's
// Keychain, and a window never sees it.
const fs = require("node:fs/promises")
const { join } = require("node:path")
const { randomUUID, createHash } = require("node:crypto")
const { execFile } = require("node:child_process")
const { promisify } = require("node:util")
const { styleTitle, styleHandle } = require("./style-name.mjs")

const maxImages = 6
const sharedId = /^[A-Za-z0-9]{12}$/
const versionId = /^[a-f0-9]{32}$/
const styleId = /^[a-f0-9-]{36}$/
const fileName = /^(\d\.jpg|clip\.mp4)$/

// Drawn again as a plain JPEG, so no camera or location details go along.
async function picture(file) {
  const sharp = require("sharp")
  for (const [edge, quality] of [
    [1280, 84],
    [1280, 70],
    [960, 65],
  ]) {
    const data = await sharp(file, { limitInputPixels: 100e6 })
      .rotate()
      .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality })
      .toBuffer()
    if (data.length <= 1.5 * 1024 * 1024) return data
  }
  throw Error("A picture is too large to share.")
}

async function seconds(file) {
  const { stdout } = await promisify(execFile)(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
    { env: mediaEnv(), timeout: 15000 }
  )
  return Number(stdout) || 0
}
const mediaEnv = () => ({
  ...process.env,
  PATH: process.env.PATH + ":/opt/homebrew/bin:/usr/local/bin",
})
// Six silent seconds, without the title or notes of the video they come from.
async function clip(source, file) {
  const start = Math.max(0, Math.min((await seconds(source)) * 0.25, 20))
  await promisify(execFile)(
    "ffmpeg",
    [
      "-nostdin",
      "-loglevel",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-ss",
      String(start),
      "-i",
      source,
      "-t",
      "6",
      "-an",
      "-sn",
      "-dn",
      "-map_metadata",
      "-1",
      "-map_chapters",
      "-1",
      "-vf",
      "fps=30,scale=960:960:force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
      "-c:v",
      "libx264",
      "-crf",
      "27",
      "-maxrate",
      "5M",
      "-bufsize",
      "8M",
      "-movflags",
      "+faststart",
      "-y",
      file,
    ],
    { env: mediaEnv(), timeout: 90000 }
  )
  if (!(await fs.stat(file)).size) throw Error("Empty clip")
}

function createCommunity({ base, dir, vault, temp, getLibrary, lastExport }) {
  const sessionFile = join(dir, "community.json")
  const drafts = new Map()
  let session
  let signing
  let cache

  async function readSession() {
    if (session !== undefined) return session
    try {
      const { sealed } = JSON.parse(await fs.readFile(sessionFile, "utf8"))
      return (session = await vault.decrypt(sealed))
    } catch (error) {
      if (error.code === "ENOENT") return (session = "")
      throw Error("Couldn’t unlock your sign-in. Unlock the Mac Keychain.", {
        cause: error,
      })
    }
  }
  async function keepSession(value) {
    session = value
    if (!value) return fs.rm(sessionFile, { force: true })
    await fs.writeFile(
      sessionFile,
      JSON.stringify({ sealed: await vault.encrypt(value) }),
      { mode: 0o600 }
    )
  }

  async function request(action, { query, body, timeout = 20000 } = {}) {
    const url = new URL(base + "/api.php")
    url.search = new URLSearchParams({ do: action, ...query })
    // Browsing works without the Keychain.
    const token = await readSession().catch((error) => {
      if (body) throw error
      return ""
    })
    let response
    try {
      response = await fetch(url, {
        method: body ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
        headers: {
          ...(token && { "X-Cast-Rapid-Session": token }),
          ...(body && { "Content-Type": "application/json" }),
        },
        body: body && JSON.stringify(body),
      })
    } catch (error) {
      throw Error("Couldn’t reach castrapid.com. Check your connection.", {
        cause: error,
      })
    }
    if (action === "file" && response.ok) return response
    const data = await response.json().catch(() => null)
    if (response.ok && data) return data
    // Signed out elsewhere, or the session ran out.
    if (response.status === 401 && token) await keepSession("")
    throw Object.assign(
      Error(
        data?.error || "Sharing isn’t available right now. Try again later."
      ),
      { status: response.status }
    )
  }

  const src = (style, name) =>
    `chop://shared/${style.id}/${style.version}/${name}`
  // The shape the rest of the app already knows how to draw.
  function toStyle(item) {
    if (!sharedId.test(item?.id) || !versionId.test(item.version)) return
    const title = styleTitle(item.title) || "Style"
    const images = Math.min(Number(item.images) || 0, maxImages)
    return {
      shared: {
        id: item.id,
        version: item.version,
        author: String(item.author),
        status: String(item.status),
        note: String(item.note ?? ""),
        source: String(item.source ?? ""),
        url: base + "/" + item.id,
      },
      name: styleHandle(title) || "Style",
      displayName: title,
      summary: String(item.summary ?? ""),
      detail: String(item.detail ?? ""),
      links: Array.isArray(item.links) ? item.links : [],
      look: item.look,
      sample: item.sample || undefined,
      assets: [
        ...Array.from({ length: images }, (_, i) => ({
          id: item.version + "-" + i,
          name: `${title} ${i + 1}.jpg`,
          mime: "image/jpeg",
          reference: true,
          note: "",
          src: src(item, i + ".jpg"),
        })),
        ...(item.clip
          ? [
              {
                id: item.version + "-clip",
                name: title + ".mp4",
                mime: "video/mp4",
                reference: true,
                note: "",
                src: src(item, "clip.mp4"),
              },
            ]
          : []),
      ],
    }
  }
  const toStyles = (list) => (list ?? []).map(toStyle).filter(Boolean)

  // A version never changes, so its files are fetched once per launch.
  const folder = () =>
    (cache ??= fs.mkdtemp(join(temp, "cast-rapid-shared-")).catch((error) => {
      cache = undefined
      throw error
    }))
  const fetching = new Map()
  async function file(id, version, name) {
    if (id === "draft") return drafts.get(version)?.file
    if (!sharedId.test(id) || !versionId.test(version) || !fileName.test(name))
      return
    const path = join(await folder(), [id, version, name].join("-"))
    if (await fs.stat(path).catch(() => null)) return path
    if (!fetching.has(path))
      fetching.set(
        path,
        (async () => {
          const response = await request("file", {
            query: { id, version, name },
            timeout: 60000,
          })
          const data = Buffer.from(await response.arrayBuffer())
          if (data.length > 8 * 1024 * 1024) throw Error("Too large")
          const partial = path + "." + randomUUID()
          await fs.writeFile(partial, data)
          await fs.rename(partial, path)
          return path
        })().finally(() => fetching.delete(path))
      )
    return fetching.get(path)
  }

  async function ownStyle(id) {
    if (!styleId.test(id)) throw Error("Save the style first.")
    const { styles } = require("./resources.cjs")
    const style = (await styles(getLibrary().root)).find((s) => s.id === id)
    if (!style) throw Error("This style is no longer there.")
    return style
  }
  const styleFile = (id, media) =>
    require("./style-media.cjs").localFile(
      getLibrary().root,
      "Styles/" + id + "/Assets/" + media,
      200 * 1024 * 1024
    )

  const actions = {
    async me() {
      if (!(await readSession())) return null
      try {
        const { styles, ...me } = await request("me")
        return { ...me, styles: toStyles(styles) }
      } catch (error) {
        if (error.status === 401) return null
        throw error
      }
    },
    async list({ search = "", page = 0 } = {}) {
      const data = await request("list", {
        query: { search: String(search).slice(0, 100), page: Number(page) },
      })
      return { styles: toStyles(data.styles), more: !!data.more }
    },
    async queue() {
      return toStyles((await request("queue")).styles)
    },
    async style(id) {
      const style = toStyle(await request("style", { query: { id } }))
      if (!style) throw Error("This style can’t be read.")
      return style
    },

    async signIn() {
      actions.cancelSignIn()
      const { id, code, interval, expires } = await request("signin", {
        body: {},
      })
      signing = { id, interval, until: Date.now() + expires * 1000 }
      // The address is fixed here, so an answer can't send people elsewhere.
      return { code: String(code), url: "https://github.com/login/device" }
    },
    // Resolves when the person has finished on GitHub, or stopped here.
    async finishSignIn() {
      const mine = signing
      while (mine && mine === signing) {
        if (Date.now() > mine.until) break
        await new Promise((done) => {
          mine.wake = done
          setTimeout(done, mine.interval * 1000)
        })
        if (mine !== signing) return "stopped"
        let reply
        try {
          reply = await request("check", { body: { id: mine.id } })
        } catch (error) {
          // A short interruption shouldn't lose the code.
          if (error.status && error.status < 500) throw error
          continue
        }
        if (mine !== signing) return "stopped"
        if (reply.state === "done") {
          signing = undefined
          if (!/^[a-f0-9]{64}$/.test(reply.session))
            throw Error("The sign-in answer can’t be read.")
          await keepSession(reply.session)
          return "done"
        }
        if (reply.state !== "waiting") {
          signing = undefined
          return reply.state === "denied" ? "denied" : "expired"
        }
        mine.interval = Number(reply.interval) || mine.interval
      }
      if (mine === signing) signing = undefined
      return mine ? "expired" : "stopped"
    },
    cancelSignIn() {
      const old = signing
      signing = undefined
      old?.wake?.()
    },
    async signOut() {
      // Signing out works offline too.
      await request("signout", { body: {} }).catch(() => {})
      await keepSession("")
    },
    async leave() {
      await request("leave", { body: {} })
      await keepSession("")
    },

    // What a style could show in motion: a video it holds, or the last MP4 of
    // the video it came from.
    async clip(id) {
      const style = await ownStyle(id)
      const movie = style.assets.find((a) => a.mime?.startsWith("video/"))
      const source = movie
        ? await styleFile(id, movie.media)
        : style.originVideo && (await lastExport(style.originVideo))?.path
      if (!source) return null
      const token = randomUUID()
      const path = join(await folder(), token + ".mp4")
      try {
        await clip(source, path)
      } catch {
        return null
      }
      drafts.set(token, { file: path, style: id })
      return { token, src: `chop://shared/draft/${token}/clip.mp4` }
    },
    async share(input) {
      const style = await ownStyle(input.id)
      const allowed = new Set(
        style.assets
          .filter((a) => /^image\//.test(a.mime))
          .map((a) => a.media)
          .concat(style.cover && style.cover !== "none" ? [style.cover] : [])
      )
      const images = []
      for (const media of (input.images ?? []).slice(0, maxImages)) {
        const path = allowed.has(media) && (await styleFile(style.id, media))
        if (!path) throw Error("A picture of this style is missing.")
        images.push((await picture(path)).toString("base64"))
      }
      const draft = input.clip && drafts.get(input.clip)
      if (input.clip && draft?.style !== style.id)
        throw Error("The moving preview is missing. Open this page again.")
      const { id } = await request("share", {
        timeout: 120000,
        body: {
          // A stable name for this style that says nothing about this Mac.
          source: uuidFrom(style.id),
          title: styleTitle(input.title),
          summary: input.summary,
          detail: input.detail,
          links: input.links ?? [],
          sample: style.sample ?? "",
          look: style.look ?? {},
          images,
          clip: draft ? (await fs.readFile(draft.file)).toString("base64") : "",
          agreed: input.agreed === true,
        },
      })
      return { id }
    },
    withdraw: (id) => request("withdraw", { body: { id } }),
    decide: ({ id, version, approve, note }) =>
      request("decide", { body: { id, version, approve, note } }),

    // Keeps a copy in My styles. Later changes online don't reach it.
    async add({ id, version }) {
      const style = await actions.style(id)
      if (style.shared.version !== version)
        throw Error("This style was just updated. Open it again to see it.")
      const { styles, storeStyle } = require("./resources.cjs")
      const library = getLibrary()
      const own = await styles(library.root)
      const taken = new Set(own.map((s) => s.name.toLowerCase()))
      const base = styleHandle(style.name).slice(0, 44) || "Style"
      let name = base
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = base + "-" + n
      const sources = {}
      const assets = []
      for (const { src, ...asset } of style.assets) {
        const path = await file(...new URL(src).pathname.slice(1).split("/"))
        const item = { ...asset, id: randomUUID() }
        sources[item.id] = { path }
        assets.push(item)
      }
      return storeStyle(
        library,
        {
          name,
          displayName: style.displayName,
          summary: style.summary,
          detail: style.detail,
          links: style.links,
          look: style.look,
          sample: style.sample,
          community: { id, author: style.shared.author },
          cover: assets.find((a) => a.mime === "image/jpeg")?.id,
          assets,
        },
        sources
      )
    },
  }
  return {
    actions,
    file,
    async close() {
      if (cache) await fs.rm(await cache, { recursive: true, force: true })
    },
  }
}

function uuidFrom(id) {
  const hex = createHash("sha256")
    .update("cast-rapid-shared:" + id)
    .digest("hex")
  return [8, 4, 4, 4, 12]
    .map(
      (
        (at) => (n) =>
          hex.slice(at, (at += n))
      )(0)
    )
    .join("-")
}

module.exports = { createCommunity, uuidFrom }
