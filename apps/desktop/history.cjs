const fs = require("node:fs/promises")
const { join, dirname, extname } = require("node:path")
const { createHash, randomUUID } = require("node:crypto")
const { inputs, contentsOf, digest } = require("./inputs.cjs")
const hash = (html) => createHash("sha256").update(html).digest("hex")
const pattern = /^\d{13}-(agent|manual|assembly|restore)-[a-f0-9]{12}\.html$/
async function versions(dir) {
  const path = join(dir, "Versions")
  await fs.mkdir(path, { recursive: true })
  if (!(await fs.lstat(path)).isDirectory())
    throw Error("Invalid version folder")
  return path
}
async function history(dir) {
  const path = await versions(dir)
  return (await fs.readdir(path, { withFileTypes: true }))
    .filter((e) => e.isFile() && pattern.test(e.name))
    .map((e) => e.name)
    .sort()
    .reverse()
}
// Styles, scripts and data the page links to. They keep their own paths, so the
// tools that made them still find them. Each version lists what they contained.
const listFile = (file) => file.replace(/\.html$/, ".files.json")
async function linked(dir, html) {
  const { clone, directory } = require("./projects.cjs")
  const { files } = await inputs(dir, html)
  const list = {}
  let folder
  for (const [name, digest] of await contentsOf(dir, files)) {
    const saved = digest + (extname(name).toLowerCase() || ".bin")
    folder ??= await directory(join(await versions(dir), "Media"))
    await clone(join(dir, name), join(folder, saved))
    list[name] = saved
  }
  return list
}
// Everything a version needs, taken now. An agent can change it afterwards.
async function capture(dir, html) {
  html = await freeze(dir, html)
  return { html, files: await linked(dir, html) }
}
async function snapshot(dir, kind, source) {
  if (!source) return
  const { html, files } =
    typeof source === "string" ? await capture(dir, source) : source
  const key = hash(html).slice(0, 12)
  const folder = await versions(dir)
  const latest = (await history(dir))[0]
  const list = JSON.stringify(files)
  if (
    latest?.endsWith(key + ".html") &&
    JSON.stringify(await filesOf(dir, latest)) === list
  )
    return latest
  const file = Date.now() + "-" + kind + "-" + key + ".html"
  if (list !== "{}") await fs.writeFile(join(folder, listFile(file)), list)
  await fs.writeFile(join(folder, file), html, { flag: "wx" })
  return file
}
async function filesOf(dir, name) {
  return fs
    .readFile(join(dir, "Versions", listFile(name)), "utf8")
    .then(JSON.parse)
    .catch((e) => {
      if (e.code === "ENOENT") return {}
      throw e
    })
}
// Put a version's linked files back. What is there now is kept as well.
async function restoreFiles(dir, name) {
  const { clone, directory } = require("./projects.cjs")
  const root = await fs.realpath(dir)
  const folder = join(root, "Versions", "Media")
  const wanted = Object.entries(await filesOf(dir, name))
  for (const [path, saved] of wanted)
    if (
      path.split("/").some((p) => !p || p.startsWith(".") || p.includes("\\")) ||
      !/^[a-f0-9]{64}\.\w{1,12}$/.test(saved) ||
      !(await fs.lstat(join(folder, saved)).catch(() => null))?.isFile()
    )
      throw Error("Missing file · " + path)
  for (const [path, saved] of wanted) {
    const file = join(root, path)
    const now = await digest(file).catch(() => null)
    if (now && saved.startsWith(now)) continue
    await directory(dirname(file))
    if ((await fs.realpath(dirname(file))) !== dirname(file))
      throw Error("Invalid file · " + path)
    if (now)
      await clone(file, join(folder, now + (extname(file).toLowerCase() || ".bin")))
    const next = join(dirname(file), "." + randomUUID())
    try {
      await clone(join(folder, saved), next)
      await fs.rename(next, file)
    } finally {
      await fs.rm(next, { force: true })
    }
  }
}
module.exports = { history, snapshot, capture, restoreFiles, hash }

// Freeze derived files before an agent can replace them. The original imported
// assets already have immutable, content-addressed names. Store frozen paths
// directly in snapshot HTML so restoration never overwrites a newer clip.
async function freeze(dir, html, copy = true) {
  const { clone, directory, mediaName } = require("./projects.cjs")
  const root = await fs.realpath(dir)
  const refs = new Map()
  const matches = html.matchAll(
    /(?:\b(?:src|poster)\s*=\s*["']|url\(\s*["']?)([^"')\r\n?#]+?\.(?:mp4|m4v|mov|webm|mkv|mp3|aac|flac|ogg|m4a|wav|opus|png|jpe?g|webp|avif|gif|svg|woff2?|ttf|otf|vtt))(?=["')?#])/gi
  )
  const changes = []
  for (const m of matches) {
    const raw = m[1]
    if (/^(?:\w+:|\/)/.test(raw)) continue
    const rel = decodeURIComponent(raw).replace(/^\.\//, "")
    if (rel.split("/").some((x) => !x || x.startsWith(".") || x.includes("\\")))
      throw Error("Invalid media path")
    const file = join(root, rel)
    if (!refs.has(rel)) {
      if (
        (await fs.realpath(file).catch(() => null)) !== file ||
        !(await fs.lstat(file)).isFile()
      )
        throw Error("Missing media · " + rel)
      let dest = rel
      if (
        !(/^assets\//.test(rel) && mediaName.test(rel.slice(7))) &&
        !/^Versions\/Media\/[a-f0-9]{64}\.\w+$/.test(rel)
      ) {
        const name = (await digest(file)) + extname(file).toLowerCase()
        if (copy)
          await clone(
            file,
            join(await directory(join(await versions(dir), "Media")), name)
          )
        dest = "Versions/Media/" + name
      }
      refs.set(rel, dest)
    }
    if (refs.get(rel) !== rel)
      changes.push([
        m.index + m[0].length - raw.length,
        raw.length,
        refs.get(rel),
      ])
  }
  for (const [i, n, dest] of changes.reverse())
    html = html.slice(0, i) + dest + html.slice(i + n)
  return html
}
async function readVersion(dir, name) {
  if (!(await history(dir)).includes(name)) throw Error("Unknown version")
  return fs.readFile(join(dir, "Versions", name), "utf8")
}
module.exports.freeze = freeze
module.exports.readVersion = readVersion
