// The one list of files a cut is made of. Copies, history, the preview and
// exports all ask here, so they agree on what "current" means.
const fs = require("node:fs/promises")
const { createReadStream } = require("node:fs")
const { createHash } = require("node:crypto")
const { dirname, join, posix } = require("node:path")

const media =
  "mp4|m4v|mov|webm|mkv|mp3|aac|flac|ogg|m4a|wav|opus|png|jpe?g|webp|avif|gif|svg|woff2?|ttf|otf|vtt"
const known = new RegExp(
  `\\.(?:${media}|css|m?js|json|glb|gltf|splat|ply|spz|wasm|csv|txt|srt)$`,
  "i"
)
const readable = /\.(?:css|m?js|json|svg|gltf)$/i
const imported = /^assets\/[a-f0-9]{64}\.[a-z0-9]{1,12}(?:$|\/)/
const frozen = /^Versions\/Media\/[a-f0-9]{64}\.\w+$/
// Kept beside the cut, and never in it.
const beside =
  /^(?:Versions(?!\/Media\/[a-f0-9]{64}\.\w+$)|Threads|edit\/frames|edit\/parts|conversation\.jsonl|video\.json|index\.html)(?:$|\/)/
const biggest = 8 * 1024 * 1024
const hash = (text) => createHash("sha256").update(text).digest("hex")

// A file with the same size, place and change times still has the same content.
const digests = new Map()
async function digest(path) {
  const info = await fs.lstat(path)
  const stamp = [info.ino, info.size, info.mtimeMs, info.ctimeMs].join()
  const old = digests.get(path)
  if (old?.stamp === stamp) return old.value
  const made = createHash("sha256")
  for await (const chunk of createReadStream(path)) made.update(chunk)
  const value = made.digest("hex")
  digests.delete(path)
  digests.set(path, { stamp, value })
  if (digests.size > 20000) digests.delete(digests.keys().next().value)
  return value
}

// A path inside the video, or nothing for links and anything outside it.
function local(raw, folder = "") {
  const text = raw.trim()
  if (!text || /^(?:[a-z][\w+.-]*:|\/|#)/i.test(text)) return
  let path
  try {
    path = decodeURIComponent(text.replace(/[?#].*$/, ""))
  } catch {
    return
  }
  const name = posix.normalize(posix.join(folder, path))
  if (
    /[\\\x00]/.test(name) ||
    name.split("/").some((p) => !p || p.startsWith("."))
  )
    return
  return name
}

// What a stylesheet, script or page names. `needed` can't be missing. The rest
// only counts when there is such a file, because any text can look like a path.
function inStyles(css) {
  const found = []
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "")
  for (const m of text.matchAll(/@import\s+(?:url\(\s*)?["']([^"'\n]+)["']/gi))
    found.push({ raw: m[1], needed: true })
  for (const m of text.matchAll(
    /url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^"')\s]+))\s*\)/gi
  ))
    found.push({ raw: m[1] ?? m[2] ?? m[3] })
  return found
}
function inScript(code) {
  const found = []
  for (const m of code.matchAll(
    /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"'\n]{1,400})["']/g
  ))
    found.push({ raw: m[1], needed: true, module: true })
  // Each quote is looked at on its own, so an apostrophe hides nothing.
  for (const m of code.matchAll(/["'`]([^"'`\n]{1,400})(?=["'`])/g)) {
    const [start] = m[1].split("${")
    if (start !== m[1])
      found.push({ raw: start.replace(/[^/]*$/, ""), folder: true })
    else if (known.test(m[1].replace(/[?#].*$/, "")))
      found.push({ raw: m[1], module: true })
    else if (m[1].endsWith("/")) found.push({ raw: m[1], folder: true })
  }
  return found
}
// A script that puts an address together can load a file nobody can see here.
const secretive = (code) =>
  /\b(?:fetch|import|importScripts|Worker)\s*\(\s*(?!["'`)])/.test(code) ||
  /\.src\s*=\s*(?!["'`])/.test(code)

async function inPage(html) {
  const { parse } = await import("parse5")
  const found = []
  const scripts = []
  function visit(node) {
    const attrs = Object.fromEntries(
      (node.attrs ?? []).map((a) => [a.name, a.value])
    )
    const tag = node.tagName
    if (attrs.src !== undefined && tag !== "iframe")
      found.push({ raw: attrs.src, needed: true })
    if (attrs.poster) found.push({ raw: attrs.poster, needed: true })
    if (tag === "link" && attrs.href)
      found.push({
        raw: attrs.href,
        needed: /\bstylesheet\b/i.test(attrs.rel ?? ""),
      })
    if (["image", "use"].includes(tag))
      found.push({ raw: attrs.href ?? attrs["xlink:href"] ?? "" })
    for (const part of (attrs.srcset ?? "").split(","))
      found.push({ raw: part.trim().split(/\s+/)[0] ?? "" })
    if (attrs.style) found.push(...inStyles(attrs.style))
    // Such as the phone screen in a shot, or the original of a cut-out.
    for (const [name, value] of Object.entries(attrs))
      if (name.startsWith("data-") && value.length < 4000)
        for (const line of value.split(/[\n|,]/)) found.push({ raw: line })
    const text = (node.childNodes ?? [])
      .filter((n) => n.nodeName === "#text")
      .map((n) => n.value)
      .join("\n")
    if (tag === "style") found.push(...inStyles(text))
    else if (tag === "script") {
      scripts.push(text)
      found.push(...inScript(text))
    } else if (text.length < 4000)
      for (const line of text.split("\n")) found.push({ raw: line })
    for (const child of node.childNodes ?? []) visit(child)
    if (node.content) visit(node.content)
  }
  visit(parse(html))
  return { found, unsure: scripts.some(secretive) }
}

// Every local file the cut uses, in a fixed order. `missing` names files the
// page asks for that aren't there. `unsure` says a script may load more.
async function inputs(dir, html) {
  const root = await fs.realpath(dir)
  const files = new Set()
  const missing = new Set()
  const page = await inPage(html)
  let { unsure } = page
  const kind = async (name) => {
    const path = join(root, name)
    if ((await fs.realpath(path).catch(() => null)) !== path) return
    const info = await fs.lstat(path)
    return info.isFile() ? info : info.isDirectory() ? "folder" : undefined
  }
  async function every(folder) {
    for (const entry of await fs.readdir(join(root, folder), {
      withFileTypes: true,
    })) {
      const name = folder + "/" + entry.name
      if (entry.name.startsWith(".") || beside.test(name)) continue
      if (entry.isDirectory()) await every(name)
      else if (entry.isFile()) await add(name)
    }
  }
  const folders = new Set()
  async function add(name) {
    if (files.has(name)) return
    files.add(name)
    if (!readable.test(name) || imported.test(name)) return
    const path = join(root, name)
    if ((await fs.lstat(path)).size > biggest) return
    const text = await fs.readFile(path, "utf8")
    if (/\.css$/i.test(name)) return follow(inStyles(text), dirname(name))
    if (/\.svg$/i.test(name))
      return follow(
        [...text.matchAll(/href\s*=\s*["']([^"'\n]{1,400})["']/gi)].map(
          (m) => ({ raw: m[1] })
        ),
        dirname(name)
      )
    // The kit's own engines are known not to load anything else by themselves.
    if (
      /\.m?js$/i.test(name) &&
      !(await fromKit(name, path)) &&
      secretive(text)
    )
      unsure = true
    return follow(inScript(text), dirname(name), true)
  }
  async function follow(found, folder = "", script = false) {
    for (const { raw, needed, module, folder: whole } of found) {
      if (whole) {
        // Such as "edit/sequence/" with a number added to it.
        const name = local(raw.replace(/\/+$/, ""))
        if (
          !name ||
          name === "assets" ||
          beside.test(name) ||
          folders.has(name)
        )
          continue
        if ((await kind(name)) !== "folder") continue
        folders.add(name)
        await every(name)
        continue
      }
      // Pages and stylesheets have one meaning for a path. In a script it can
      // start at the page or, in a module, at the script itself.
      const places = script ? (module ? [folder, ""] : [""]) : [folder]
      const names = [
        ...new Set(places.map((p) => local(raw, p === "." ? "" : p))),
      ].filter(Boolean)
      let seen = false
      for (const name of names) {
        if (beside.test(name) || (!needed && !known.test(name))) continue
        const info = await kind(name)
        if (!info || info === "folder") continue
        seen = true
        await add(name)
      }
      if (needed && !seen && names.length) missing.add(names[0])
    }
  }
  await follow(page.found)
  return { files: [...files].sort(), missing: [...missing].sort(), unsure }
}
async function fromKit(name, path) {
  const own = join(__dirname, "kit/lib", posix.basename(name))
  if (!(await fs.lstat(own).catch(() => null))?.isFile()) return false
  return (await digest(own)) === (await digest(path))
}

// Files with the content in their name never change. The rest are read.
const stable = (name) => imported.test(name) || frozen.test(name)
async function contentsOf(dir, files) {
  const root = await fs.realpath(dir)
  const list = []
  for (const name of files)
    if (!stable(name)) list.push([name, await digest(join(root, name))])
  return list
}
// The version of a cut that everything shows. Without files that can change it
// is the page's own hash, as it always was.
async function revisionOf(dir, html, found) {
  const { files } = found ?? (await inputs(dir, html))
  const list = await contentsOf(dir, files)
  return list.length ? hash(JSON.stringify([html, list])) : hash(html)
}
function complete({ missing }) {
  if (missing.length)
    throw Error(
      `Missing file${missing.length > 1 ? "s" : ""} · ${missing.slice(0, 3).join(", ")}` +
        (missing.length > 3 ? ` and ${missing.length - 3} more` : "")
    )
}

module.exports = { inputs, revisionOf, contentsOf, complete, stable, digest }
