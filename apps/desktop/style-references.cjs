// Turns what someone points at into things an agent can look at: pictures and
// short texts in one folder. The app does the reading, so it works the same
// with every agent, and the agent itself needs no network access.
const fs = require("node:fs/promises")
const { execFile } = require("node:child_process")
const { promisify } = require("node:util")
const { extname, join, relative } = require("node:path")

const run = promisify(execFile)
const pictures = /\.(png|jpe?g|webp)$/i
const movies = /\.(mp4|m4v|mov|webm|mkv|gif)$/i
const texts =
  /\.(md|mdx|txt|css|scss|less|json|ya?ml|toml|html|svg|jsx?|tsx?|mjs|cjs|vue|svelte|glsl|frag)$/i
const biggestPicture = 8 * 1024 * 1024

function toolEnvironment() {
  return {
    ...process.env,
    PATH: process.env.PATH + ":/opt/homebrew/bin:/usr/local/bin",
  }
}
const ffmpeg = (args, signal) =>
  run(
    process.env.HYPERFRAMES_FFMPEG_PATH || "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-protocol_whitelist",
      "file,pipe",
      ...args,
    ],
    { timeout: 60000, signal, env: toolEnvironment() }
  )
async function lengthOf(file, signal) {
  const { stdout } = await run(
    process.env.HYPERFRAMES_FFPROBE_PATH || "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
    { timeout: 20000, signal, env: toolEnvironment() }
  )
  return Number(stdout.trim()) || 0
}

/* What kind of thing a link is */

const video =
  /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com|dailymotion\.com|twitch\.tv|loom\.com|streamable\.com)$/
function repository(href) {
  const url = new URL(href)
  if (!/^(www\.)?github\.com$/.test(url.hostname)) return
  const [owner, name, kind, branch, ...path] = url.pathname
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent)
  const plain = /^[\w.-]+$/
  if (!plain.test(owner ?? "") || !plain.test(name ?? "")) return
  // Pages such as github.com/topics/motion are ordinary web pages.
  if (/^(topics|features|orgs|sponsors|settings|marketplace)$/.test(owner))
    return
  const inside = kind === "tree" || kind === "blob"
  return {
    owner,
    name: name.replace(/\.git$/, ""),
    branch: inside ? branch : undefined,
    path: inside ? path.join("/") : "",
  }
}
function sourceOf(href) {
  if (repository(href)) return "github"
  const { hostname, pathname } = new URL(href)
  // Posts there can be words only, so they are opened as pages first.
  if (video.test(hostname) || movies.test(pathname)) return "video"
  return "page"
}

/* Videos */

// An even look at the whole video, and three bursts that show how things move.
async function studyVideo(file, dir, prefix = "", signal) {
  const length = await lengthOf(file, signal)
  const count = length > 12 ? 12 : length > 3 ? 9 : 6
  const files = []
  const times = []
  const small =
    "scale=1280:1280:force_original_aspect_ratio=decrease:force_divisible_by=2"
  const stills = Array.from({ length: count }, (_, i) => ({
    at: length ? (length * (i + 0.5)) / count : i * 0.2,
    name: `${prefix}still-${String(i + 1).padStart(2, "0")}.jpg`,
  }))
  for (let i = 0; i < stills.length; i += 4)
    await Promise.all(
      stills.slice(i, i + 4).map(async ({ at, name }) => {
        await ffmpeg(
          ["-ss", at.toFixed(2), "-i", file, "-frames:v", "1", "-vf"].concat(
            small,
            ["-q:v", "3", join(dir, name)]
          ),
          signal
        ).catch((error) => {
          if (signal?.aborted) throw error
        })
      })
    )
  for (const { at, name } of stills)
    if (await isFile(join(dir, name))) {
      files.push(name)
      times.push(Number(at.toFixed(1)))
    }
  if (!files.length) throw Error("This video has no picture to look at.")
  const overview = prefix + "overview.jpg"
  // Numbers can have gaps, so every still is its own input.
  const cell =
    "scale=480:480:force_original_aspect_ratio=decrease,pad=480:480:-1:-1:color=black,setsar=1"
  const columns = Math.ceil(Math.sqrt(files.length))
  await ffmpeg(
    [
      ...files.flatMap((name) => ["-i", join(dir, name)]),
      "-filter_complex",
      files.map((_, i) => `[${i}:v]${cell}[c${i}]`).join(";") +
        ";" +
        files.map((_, i) => `[c${i}]`).join("") +
        `concat=n=${files.length}:v=1:a=0,tile=${columns}x${Math.ceil(files.length / columns)}[out]`,
      "-map",
      "[out]",
      "-frames:v",
      "1",
      "-q:v",
      "3",
      join(dir, overview),
    ],
    signal
  )
  const bursts = []
  for (const [i, part] of [0.15, 0.5, 0.8].entries()) {
    if (length < 2 && i) break
    const at = Math.max(0, Math.min(length * part, length - 1.6))
    const name = `${prefix}motion-${i + 1}.jpg`
    await ffmpeg(
      [
        "-ss",
        at.toFixed(2),
        "-t",
        "1.5",
        "-i",
        file,
        "-frames:v",
        "1",
        "-vf",
        "fps=8,scale=480:-2,tile=4x3",
        "-q:v",
        "4",
        join(dir, name),
      ],
      signal
    ).catch((error) => {
      if (signal?.aborted) throw error
    })
    if (await isFile(join(dir, name)))
      bursts.push({ file: name, from: Number(at.toFixed(1)) })
  }
  return {
    pictures: files,
    look: [overview, ...bursts.map((b) => b.file)],
    brief: [
      `A video of ${length.toFixed(1)} seconds.`,
      `${overview} shows ${files.length} moments of it, left to right and top to bottom, at ${times.join(", ")} seconds. The same moments are there one by one, larger, as ${files[0]} to ${files.at(-1)}.`,
      ...bursts.map(
        (b) =>
          `${b.file} shows 1.5 seconds from ${b.from} seconds, 8 pictures a second, so you can see how things move.`
      ),
    ].join("\n"),
  }
}
const isFile = async (path) =>
  !!(await fs.lstat(path).catch(() => null))?.isFile()

/* GitHub */

const telling =
  /(^|\/)(readme|design|style|styles|styleguide|brand|theme|themes|tokens?|palette|colou?rs?|typography|motion|animat(?:e|ions?)|keyframes?|transitions?|globals?|tailwind\.config|skill|prompt|look)[\w.-]*$/i
// Single moves, as animation libraries name their files.
const moves =
  /(^|\/)(ease|easing|spring|bounc|fade|slide|zoom|swing|wobble|pulse|reveal|stagger)[\w.-]*\.(css|scss|less|js|ts|jsx|tsx|json)$/i
// How a project's own website looks says little about the project.
const website = /(^|\/)(docs?|website|site|www)\/.*\.(css|scss|less|js|ts)$/i
const shown =
  /preview|demo|screenshot|example|sample|cover|hero|showcase|poster|output|frame/i
const boring =
  /(^|\/)(node_modules|dist|build|vendor|\.github|tests?|__tests__|locales?|i18n|coverage)\/|(^|\/)(package-lock|yarn|pnpm-lock|bun|composer)[\w.-]*$|\.min\.|favicon|badge|(^|\/)(logo|icon)s?[\w-]*\.(png|svg)$/i

// The files that say most about how something looks, best first.
function choose(tree, path = "") {
  const score = (name, pattern) => {
    let points = pattern.test(name)
      ? 6
      : pattern === telling && moves.test(name)
        ? 5
        : 0
    if (website.test(name)) points -= 2
    if (path && (name === path || name.startsWith(path + "/"))) points += 10
    return points - name.split("/").length * 0.5
  }
  const best = (test, pattern, most, count) =>
    tree
      .filter(
        (f) =>
          test.test(f.path) &&
          f.size > 0 &&
          f.size <= most &&
          !boring.test(f.path)
      )
      .map((f) => ({ ...f, points: score(f.path, pattern) }))
      .sort((a, b) => b.points - a.points || a.path.localeCompare(b.path))
      .slice(0, count)
  return {
    texts: best(texts, telling, 120 * 1024, 12).filter(
      (f) => f.points > 3 || f.path === path
    ),
    pictures: best(pictures, shown, 6 * 1024 * 1024, 6),
    movies: best(movies, shown, 30 * 1024 * 1024, 1),
  }
}

async function readRepository(
  href,
  dir,
  signal,
  { api = "https://api.github.com", raw = "https://raw.githubusercontent.com" }
) {
  const repo = repository(href)
  const limit = AbortSignal.any(
    [signal, AbortSignal.timeout(60000)].filter(Boolean)
  )
  const get = async (url, accept) => {
    const response = await fetch(url, {
      signal: limit,
      headers: {
        "User-Agent": "Cast-Rapid",
        ...(accept && { Accept: accept }),
      },
    })
    if (response.ok) return response
    throw Object.assign(
      Error(
        response.status === 404
          ? "There is no public repository at this link."
          : response.status === 403 || response.status === 429
            ? "GitHub is limiting requests. Try again in an hour."
            : "GitHub answered with error " + response.status + "."
      ),
      { status: response.status }
    )
  }
  const base = `${api}/repos/${repo.owner}/${repo.name}`
  const about = await (await get(base, "application/vnd.github+json")).json()
  const branch = repo.branch || about.default_branch
  const listing = await get(
    `${base}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    "application/vnd.github+json"
  )
    .then((r) => r.json())
    .catch((error) => {
      if (limit.aborted) throw error
      return {}
    })
  const tree = (listing.tree ?? []).filter(
    (f) => f.type === "blob" && typeof f.path === "string"
  )
  const chosen = choose(tree, repo.path)
  const fetched = async (file, name) => {
    const address = [repo.owner, repo.name, branch, ...file.path.split("/")]
      .map(encodeURIComponent)
      .join("/")
    const response = await get(`${raw}/${address}`)
    await fs.writeFile(
      join(dir, name),
      Buffer.from(await response.arrayBuffer())
    )
    return { name, path: file.path }
  }
  const quietly = (list, prefix, change = (e) => e) =>
    Promise.all(
      list.map((file, i) =>
        fetched(
          file,
          `${prefix}-${i + 1}${change(extname(file.path).toLowerCase())}`
        ).catch((error) => {
          if (limit.aborted) throw error
        })
      )
    ).then((all) => all.filter(Boolean))
  // A script is only read here, so it gets a name nothing would run.
  const [words, images, clips] = await Promise.all([
    quietly(chosen.texts, "text", (e) => e + ".txt"),
    quietly(chosen.pictures, "picture"),
    quietly(chosen.movies, "movie"),
  ])
  const found = {
    pictures: images.map((f) => f.name),
    look: [],
    brief: "",
  }
  let moving = ""
  for (const clip of clips) {
    const study = await studyVideo(
      join(dir, clip.name),
      dir,
      "movie-",
      limit
    ).catch((error) => {
      if (limit.aborted) throw error
    })
    await fs.rm(join(dir, clip.name), { force: true })
    if (!study) continue
    found.pictures.push(...study.pictures)
    found.look.push(...study.look)
    moving = `${clip.path} in it is a moving picture. ${study.brief}`
  }
  found.brief = [
    `The GitHub repository ${repo.owner}/${repo.name}.`,
    about.description && `Its description: ${about.description}`,
    about.language && `Main language: ${about.language}`,
    about.topics?.length && `Topics: ${about.topics.join(", ")}`,
    about.license?.spdx_id && `Licence: ${about.license.spdx_id}`,
    repo.path && `The link points at ${repo.path}.`,
    words.length &&
      "Texts saved from it:\n" +
        words.map((f) => `- ${f.name} is ${f.path}`).join("\n"),
    images.length &&
      "Pictures saved from it:\n" +
        images.map((f) => `- ${f.name} is ${f.path}`).join("\n"),
    moving,
    tree.length &&
      "Some of its files: " +
        tree
          .filter((f) => !boring.test(f.path))
          .slice(0, 80)
          .map((f) => f.path)
          .join(", "),
  ]
    .filter(Boolean)
    .join("\n")
  return { ...found, name: `${repo.owner}/${repo.name}` }
}

/* Links */

async function readLink(href, dir, signal, options = {}) {
  const source = sourceOf(href)
  if (source === "github") return readRepository(href, dir, signal, options)
  if (source === "video") {
    const { download } = require("./resources.cjs")
    const item = await download(dir, href, signal, { small: true })
    const folder = join(dir, "Downloads")
    try {
      const study = await studyVideo(
        join(folder, item.download),
        dir,
        "",
        signal
      )
      const name = item.name.replace(/\.\w+$/, "")
      return { ...study, name, brief: `“${name}”\n${study.brief}` }
    } finally {
      // The pictures are enough. The video itself can always be found again.
      await fs.rm(folder, { recursive: true, force: true })
    }
  }
  const site = await require("./site.cjs").capture(dir, href, {
    signal,
    plain: true,
  })
  const { bg, ink, accent, others } = site.colors
  return {
    name: site.title || new URL(href).hostname.replace(/^www\./, ""),
    pictures: [
      ...site.screens.slice(0, 5),
      ...site.pictures.map((p) => p.file),
    ],
    look: [],
    brief: [
      `The web page ${site.url}, “${site.title}”.`,
      site.description && `Description: ${site.description}`,
      `Measured colours: background ${bg}, text ${ink}, accent ${accent}` +
        (others.length ? `, also ${others.join(", ")}` : ""),
      site.font.site &&
        `It uses the font ${site.font.site}. The closest one in the app is ${site.font.use}.`,
      `Its screens from top to bottom: ${site.screens.slice(0, 5).join(", ")}`,
    ]
      .filter(Boolean)
      .join("\n"),
  }
}

/* Files and folders from the Mac */

async function filesIn(root) {
  const found = []
  const folders = [root]
  for (let i = 0; i < folders.length && i < 60 && found.length < 400; i++)
    for (const entry of await fs.readdir(folders[i], { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue
      const path = join(folders[i], entry.name)
      if (entry.isDirectory()) folders.push(path)
      else if (entry.isFile()) found.push(path)
    }
  return found.slice(0, 400)
}
// `file` is inside `dir`. Names in the result are relative to `dir`.
async function readFile(file, name, dir, signal, prefix = "") {
  const path = join(dir, file)
  const info = await fs.lstat(path)
  if (info.isDirectory()) {
    const all = await filesIn(path)
    const names = all.map((f) => relative(dir, f))
    const images = names.filter((f) => pictures.test(f)).slice(0, 8)
    const clips = names.filter((f) => movies.test(f)).slice(0, 2)
    const found = { name, pictures: [...images], look: [], brief: "" }
    const parts = [
      `The folder “${name}”.`,
      all.length
        ? "Its files: " + names.slice(0, 120).join(", ")
        : "It is empty.",
    ]
    for (const [i, clip] of clips.entries()) {
      const study = await studyVideo(
        join(dir, clip),
        dir,
        `clip-${i + 1}-`,
        signal
      ).catch((error) => {
        if (signal?.aborted) throw error
      })
      if (!study) continue
      found.pictures.push(...study.pictures)
      found.look.push(...study.look)
      parts.push(`${clip}: ${study.brief}`)
    }
    return { ...found, brief: parts.join("\n") }
  }
  if (movies.test(name)) {
    const study = await studyVideo(path, dir, prefix, signal)
    return { ...study, name, brief: `“${name}”\n${study.brief}` }
  }
  if (/\.(png|jpe?g|webp|heic|heif|avif|tiff?|bmp)$/i.test(name)) {
    let shownAs = file
    if (!pictures.test(name) || info.size > biggestPicture) {
      shownAs = prefix + "view.jpg"
      await ffmpeg(
        ["-i", path, "-frames:v", "1", "-vf"].concat(
          "scale=2000:2000:force_original_aspect_ratio=decrease",
          ["-q:v", "3", join(dir, shownAs)]
        ),
        signal
      )
    }
    return {
      name,
      pictures: [shownAs],
      look: [],
      brief: `The picture “${name}” is ${shownAs}.`,
    }
  }
  return {
    name,
    pictures: [],
    look: [],
    brief: `The file “${name}” is ${file}.`,
  }
}

module.exports = {
  choose,
  readFile,
  readLink,
  readRepository,
  repository,
  sourceOf,
  studyVideo,
}
