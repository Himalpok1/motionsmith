// Looks through the library for things that are broken, need a fix or are no
// longer needed. This part uses no model, so it is free and always the same.
// It only reads. Findings name what can be done, and the user decides.
const fs = require("node:fs/promises")
const { basename, join } = require("node:path")
const { kit } = require("./studio.cjs")
const { videoAssets } = require("./projects.cjs")

const day = 86400000
// Older versions of the app cut a style's instructions off at these lengths.
const limits = [16000, 40000]
const exists = (path) =>
  fs.stat(path).then(
    (info) => info.size > 0,
    () => false
  )
const titleOf = (style) => style.displayName || style.name
const names = (list) =>
  list.length < 3
    ? list.join(" and ")
    : list.slice(0, 2).join(", ") + ` and ${list.length - 2} more`
function megabytes(bytes) {
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + " GB"
  return bytes >= 1e6
    ? Math.round(bytes / 1e6) + " MB"
    : Math.ceil(bytes / 1e3) + " KB"
}
function cutOff(detail) {
  return (
    limits.some((n) => Math.abs(detail.length - n) < 2) ||
    (detail.match(/^\s*```/gm)?.length ?? 0) % 2 === 1
  )
}
function words(text) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}#]{4,}/gu) ?? [])
}
// How much of the words two styles share, from 0 to 1.
function alike(a, b) {
  const one = words(a)
  const two = words(b)
  if (one.size < 20 || two.size < 20) return 0
  let both = 0
  for (const word of one) if (two.has(word)) both++
  return both / (one.size + two.size - both)
}

async function checkVideos(library, uses, now) {
  const found = []
  for (const { dir, video } of library.records.values()) {
    const about = { type: "video", id: video.id, name: video.title }
    if (video.damaged || video.threads?.some((t) => t.damaged))
      found.push({
        key: "damaged:" + video.id,
        level: "broken",
        about,
        title: "Part of a conversation can’t be read",
        detail:
          "Open the video to go on with the messages that are still good. The damaged file is kept.",
        action: { type: "openVideo", id: video.id },
      })
    const missing = []
    for (const asset of videoAssets(video)) {
      if (asset.media && !(await exists(join(dir, "assets", asset.media))))
        missing.push(asset.name || asset.media)
      if (asset.styleId)
        uses.set(asset.styleId, (uses.get(asset.styleId) ?? 0) + 1)
    }
    const html = await fs
      .readFile(join(dir, "index.html"), "utf8")
      .catch(() => "")
    if (html) {
      const cut = await require("./inputs.cjs")
        .inputs(dir, html)
        .catch(() => ({ missing: [] }))
      missing.push(...[...cut.missing].map((name) => basename(name)))
    }
    if (missing.length) {
      const list = [...new Set(missing)]
      found.push({
        key: "missing:" + video.id,
        level: "broken",
        about,
        title: `${list.length === 1 ? "A file is" : list.length + " files are"} missing`,
        detail: `This video uses ${names(list)}, but ${list.length === 1 ? "it isn’t" : "they aren’t"} in its folder. Ask your agent to replace ${list.length === 1 ? "it" : "them"}, or attach ${list.length === 1 ? "it" : "them"} again.`,
        action: { type: "openVideo", id: video.id },
      })
    }
    const said =
      video.messages.length +
      (video.threads ?? []).reduce((n, t) => n + t.messages.length, 0)
    if (!html && said < 2 && now - video.time > day)
      found.push({
        key: "empty:" + video.id,
        level: "unneeded",
        about,
        title: "This video was never made",
        detail: "It has no cut and no reply. You can move it to the Trash.",
        action: { type: "trashVideo", id: video.id },
      })
  }
  return found
}

async function checkStyles(library, styles) {
  const found = []
  for (const style of styles) {
    const about = { type: "style", id: style.id, name: titleOf(style) }
    const action = { type: "openStyle", id: style.id }
    const folder = join(library.root, "Styles", style.id, "Assets")
    if (cutOff(style.detail))
      found.push({
        key: "cut:" + style.id,
        level: "broken",
        about,
        title: "The instructions stop in the middle",
        detail: `They break off after ${style.detail.length.toLocaleString("en")} characters, so agents miss how it ends. The helper can suggest a clean ending.`,
        action,
      })
    else if (style.detail.trim().length < 80 && !style.assets.length)
      found.push({
        key: "thin:" + style.id,
        level: "fix",
        about,
        title: "The instructions are very short",
        detail:
          "Agents will guess most of the look. Add colours, type and movement, or a picture.",
        action,
      })
    const missing = []
    for (const asset of style.assets)
      if (!(await exists(join(folder, asset.media))))
        missing.push(asset.name || asset.media)
    if (missing.length)
      found.push({
        key: "stylefiles:" + style.id,
        level: "broken",
        about,
        title: `${missing.length === 1 ? "A reference file is" : missing.length + " reference files are"} missing`,
        detail: `${names(missing)} can’t be found in the style’s folder. Open the style and add ${missing.length === 1 ? "it" : "them"} again.`,
        action,
      })
  }
  styles.forEach((one, i) => {
    for (const two of styles.slice(i + 1))
      if (alike(one.detail, two.detail) > 0.6)
        found.push({
          key: ["alike", one.id, two.id].join(":"),
          level: "unneeded",
          about: { type: "style", id: two.id, name: titleOf(two) },
          title: `Almost the same as ${titleOf(one)}`,
          detail:
            "Most of the instructions are the same. Keep the one you like best.",
          action: { type: "openStyle", id: two.id },
        })
  })
  return found
}

async function checkAssets(library, styles, looks) {
  const found = []
  const ids = new Set(styles.map((s) => s.id))
  const known = new Set([...styles, ...looks].map((s) => s.name.toLowerCase()))
  for (const asset of library.styleAssets?.values() ?? []) {
    const about = { type: "asset", id: asset.id, name: asset.name }
    const missing = []
    for (const file of asset.files)
      if (
        !(await exists(
          join(library.root, "Style Assets", asset.id, "Files", file.media)
        ))
      )
        missing.push(file.name)
    if (missing.length)
      found.push({
        key: "assetfiles:" + asset.id,
        level: "broken",
        about,
        title: "This drawing lost its files",
        detail: `${names(missing)} can’t be found. Draw it again in Styles, or remove it.`,
        action: { type: "trashAsset", id: asset.id },
      })
    else if (
      asset.style.id
        ? !ids.has(asset.style.id)
        : !known.has(asset.style.name.toLowerCase())
    )
      found.push({
        key: "lost:" + asset.id,
        level: "unneeded",
        about,
        title: "Its style is gone",
        detail: `This was drawn for ${asset.style.name}, which is no longer in your library.`,
        action: { type: "trashAsset", id: asset.id },
      })
  }
  return found
}

// What ships with the app. Something missing here means a damaged copy.
async function checkKit() {
  const looks = await require("./looks.cjs").looks()
  const formats = require("./formats.cjs").formats()
  const shots = require("./shots.cjs").shots()
  const effects = require("./effects.cjs").effects()
  const broken = []
  const look = async (list, folder, kind, files) => {
    for (const item of list)
      for (const file of files)
        if (!(await exists(join(kit, folder, item.name, file)))) {
          broken.push(kind + " " + item.displayName)
          break
        }
  }
  const previews = ["preview.mp4", "preview.webp"]
  await look(looks, "looks", "look", [
    ...previews,
    "look.md",
    "moves.md",
    "example.html",
  ])
  await look(formats, "formats", "format", [...previews, "format.md"])
  await look(shots, "shots", "shot", previews)
  await look(effects, "effects", "effect", previews)
  for (const item of looks)
    if (!item.moves.rules.length || !item.moves.code)
      broken.push("look " + item.displayName)
  for (const face of require("./kit/fonts/fonts.json"))
    if (!(await exists(join(kit, "fonts", face.file))))
      broken.push("font " + face.family)
  const list = [...new Set(broken)]
  return {
    looks,
    formats,
    shots,
    effects,
    findings: list.length
      ? [
          {
            key: "kit",
            level: "broken",
            about: { type: "app", name: "Built-in looks and tools" },
            title: `${list.length === 1 ? "One part" : list.length + " parts"} of the app ${list.length === 1 ? "is" : "are"} damaged`,
            detail: `Missing or incomplete: ${names(list)}. Install Cast Rapid again to repair it. Your videos stay.`,
          },
        ]
      : [],
  }
}

function checkStorage(space) {
  const found = []
  if (space.disk && space.disk.free < 10e9)
    found.push({
      key: "disk",
      level: "fix",
      about: { type: "storage", id: "disk", name: "This Mac" },
      title: "Your Mac is almost full",
      detail: `Only ${megabytes(space.disk.free)} is free. Exports can fail without room to work.`,
      action: { type: "openStorage" },
    })
  for (const item of space.items) {
    if (item.safety === "safe" && item.frees > 200e6)
      found.push({
        key: "clear:" + item.id,
        level: "unneeded",
        about: { type: "storage", id: item.id, name: item.name },
        title: `${megabytes(item.frees)} can go`,
        detail: item.about,
        action: { type: "clear", id: item.id },
      })
    if (item.id === "strays")
      for (const stray of item.items)
        found.push({
          key: "stray:" + stray.id,
          level: "broken",
          about: { type: "storage", id: stray.id, name: stray.name },
          title: {
            video: "A video folder doesn’t open",
            style: "A style folder doesn’t open",
            asset: "A style asset doesn’t open",
          }[stray.kind],
          detail: `Its description is missing or damaged. It takes ${megabytes(stray.size)}. Look at it in Finder before you move it to the Trash.`,
          action: { type: "trashStray", id: stray.id },
          folder: true,
        })
  }
  return found
}

const order = { broken: 0, fix: 1, unneeded: 2 }

// Everything the checks found, and what the model gets to know about the app.
async function inspect({ library, storage, now = Date.now() }) {
  const uses = new Map()
  const [space, styles, tools] = await Promise.all([
    storage.overview(),
    require("./resources.cjs").styles(library.root),
    checkKit(),
  ])
  const findings = [
    ...(await checkVideos(library, uses, now)),
    ...(await checkStyles(library, styles)),
    ...(await checkAssets(library, styles, tools.looks)),
    ...tools.findings,
    ...checkStorage(space),
  ].sort((a, b) => order[a.level] - order[b.level])
  return {
    findings,
    space,
    styles,
    uses,
    tools,
    looked: {
      videos: library.records.size,
      styles: styles.length,
      assets: library.styleAssets?.size ?? 0,
      looks: tools.looks.length,
      formats: tools.formats.length,
      shots: tools.shots.length,
      effects: tools.effects.length,
      files: space.items.reduce((n, item) => n + item.files, 0),
    },
  }
}

module.exports = { alike, cutOff, inspect, megabytes }
