// What the app keeps on this Mac, how much space it takes, and what may go.
// The window only ever sends the id of something listed here, never a path.
const fs = require("node:fs/promises")
const { basename, join, sep } = require("node:path")

// Work that a crash or a forced quit can leave in the temporary folder.
const leftover =
  /^(?:chop-(?:preview|title|speech)-|motionsmith-(?:asset|sample|voice|agent)-)[A-Za-z0-9-]+$/
const day = 86400000

function native(path) {
  try {
    return require("./dist/controls.node").fileUsage(path)
  } catch {
    return null
  }
}
// Every file below a folder. Links are never followed.
async function filesIn(dir) {
  const files = []
  async function look(path) {
    const entries = await fs
      .readdir(path, { withFileTypes: true })
      .catch(() => [])
    await Promise.all(
      entries.map(async (entry) => {
        const file = join(path, entry.name)
        if (entry.isDirectory()) return look(file)
        const info = await fs.lstat(file).catch(() => null)
        if (!info) return
        const taken = info.blocks * 512
        const [own, copies, family] = (info.isFile() && native(file)) || [
          taken,
          1,
          info.dev + ":" + info.ino,
        ]
        files.push({ path: file, taken, own, copies, family })
      })
    )
  }
  const info = await fs.lstat(dir).catch(() => null)
  if (info?.isDirectory()) await look(dir)
  else if (info?.isFile()) {
    const taken = info.blocks * 512
    files.push({ path: dir, taken, own: taken, copies: 1, family: dir })
  }
  return files
}
// Copies share their space, so each group of copies counts once. Deleting all
// of them frees it. Deleting some only frees what those changed.
function spaceOf(files) {
  const families = new Map()
  for (const file of files) {
    const f = families.get(file.family) ?? { taken: 0, own: 0, here: 0 }
    f.taken = Math.max(f.taken, file.taken)
    f.own += file.own
    f.copies = file.copies
    f.here++
    families.set(file.family, f)
  }
  let size = 0,
    frees = 0
  for (const f of families.values()) {
    size += f.taken
    frees += f.here >= f.copies ? Math.max(f.taken, f.own) : f.own
  }
  return { size, frees, files: files.length }
}

// `safety` is what the user reads first: "safe" comes back by itself, "again"
// can be downloaded once more, "yours" is work that only the user can judge,
// and "keep" is what the app needs.
function createStorage({
  profile,
  temp,
  caches,
  voicesFolder,
  appFolder,
  getLibrary,
  busy = () => false,
  trash,
  voices = { list: async () => [], remove: async () => {} },
}) {
  const exportsFolder = join(profile, "exports")
  const undo = join(caches, "history")
  const speech = join(caches, "parakeet")

  // Folders that can be emptied. Everything else has its own way to go.
  async function clearable(id) {
    if (id === "undo") return [undo]
    if (id === "renders")
      return [join(exportsFolder, "renders"), join(exportsFolder, "previews")]
    if (id === "compiled") return [join(caches, "node-compile-cache")]
    if (id === "speech") return [speech]
    if (id === "leftovers") return leftovers()
    throw Error("This can’t be cleared.")
  }
  async function leftovers() {
    const found = []
    for (const name of await fs.readdir(temp).catch(() => [])) {
      if (!leftover.test(name)) continue
      const path = join(temp, name)
      const info = await fs.lstat(path).catch(() => null)
      // A running copy of the app or a test may still use a newer one.
      if (info && Date.now() - info.mtimeMs > day) found.push(path)
    }
    return found
  }
  // Folders of videos, styles and assets that the app can't open.
  async function strays() {
    const library = getLibrary()
    if (!library) return []
    const found = []
    const known = new Set([...library.records.values()].map((r) => r.dir))
    const check = async (folder, kind, opens) => {
      const entries = await fs
        .readdir(folder, { withFileTypes: true })
        .catch(() => [])
      for (const entry of entries) {
        const path = join(folder, entry.name)
        if (!entry.isDirectory() || entry.name.startsWith(".") || opens(path))
          continue
        found.push({ id: path.slice(library.root.length + 1), path, kind })
      }
    }
    const projects = join(library.root, "Projects")
    for (const name of await fs.readdir(projects).catch(() => []))
      await check(join(projects, name, "Videos"), "video", (p) => known.has(p))
    const styles = new Set(
      (await require("./resources.cjs").styles(library.root)).map((s) => s.id)
    )
    await check(join(library.root, "Styles"), "style", (p) =>
      styles.has(basename(p))
    )
    await check(join(library.root, "Style Assets"), "asset", (p) =>
      library.styleAssets?.has(basename(p))
    )
    return found
  }

  async function overview() {
    const library = getLibrary()
    const [libraryFiles, profileFiles, voiceFiles, appFiles, old, lost, disk] =
      await Promise.all([
        library ? filesIn(library.root) : [],
        filesIn(profile),
        filesIn(voicesFolder),
        appFolder ? filesIn(appFolder) : [],
        leftovers(),
        strays(),
        fs.statfs(profile).catch(() => null),
      ])
    const cacheFiles = caches.startsWith(profile + sep)
      ? profileFiles.filter((f) => f.path.startsWith(caches + sep))
      : // Without the app's own cache folder, only its speech model is ours.
        await filesIn(speech)
    const oldFiles = (await Promise.all(old.map(filesIn))).flat()
    const used = new Set()
    const take = (files, ...folders) => {
      const picked = files.filter(
        (f) =>
          !used.has(f) &&
          folders.some((d) => f.path === d || f.path.startsWith(d + sep))
      )
      picked.forEach((f) => used.add(f))
      return picked
    }

    const items = []
    const add = (item, files) => {
      const space = spaceOf(files)
      items.push({ ...item, ...space })
      return space
    }

    if (library) {
      const under = (...path) => join(library.root, ...path)
      const strayFiles = take(libraryFiles, ...lost.map((s) => s.path))
      const videos = []
      const all = []
      for (const { dir, video } of library.records.values()) {
        const files = take(libraryFiles, dir)
        all.push(...files)
        const part = (name) =>
          spaceOf(files.filter((f) => f.path.startsWith(join(dir, name) + sep)))
            .size
        videos.push({
          id: video.id,
          name: video.title,
          project: video.project || undefined,
          time: video.time,
          media: part("assets"),
          versions: part("Versions"),
          ...spaceOf(files),
        })
      }
      add(
        {
          id: "videos",
          section: "work",
          name: "Videos",
          safety: "yours",
          path: under("Projects"),
          about:
            "Your videos with their clips, sound, earlier versions and conversations.",
          items: videos.sort((a, b) => b.frees - a.frees || b.size - a.size),
        },
        all
      )
      add(
        {
          id: "downloads",
          section: "work",
          name: "Downloads",
          safety: "again",
          path: under("Downloads"),
          about:
            "Clips fetched from links. Videos keep their own copy, so unused ones can go.",
          open: "settings",
        },
        take(libraryFiles, under("Downloads"))
      )
      add(
        {
          id: "styles",
          section: "work",
          name: "Styles and their assets",
          safety: "yours",
          path: under("Styles"),
          about: "Your saved styles, their pictures and the drawings for them.",
          open: "styles",
        },
        take(libraryFiles, under("Styles"), under("Style Assets"))
      )
      if (lost.length)
        add(
          {
            id: "strays",
            section: "work",
            name: "Folders that don’t open",
            safety: "yours",
            path: lost[0].path,
            about:
              "Something in these is missing or damaged, so the app leaves them alone.",
            items: lost.map((s) => ({
              id: s.id,
              name: `A ${s.kind} · ${basename(s.path).slice(0, 8)}`,
              kind: s.kind,
              ...spaceOf(
                strayFiles.filter((f) => f.path.startsWith(s.path + sep))
              ),
            })),
          },
          strayFiles
        )
      // Whatever else is in the library: the media of projects and the shared
      // media, which videos copy from.
      add(
        {
          id: "media",
          section: "work",
          name: "Shared media",
          safety: "yours",
          path: under("Global Media"),
          about:
            "Clips, pictures and sounds saved for a project or all videos.",
          open: "assets",
        },
        libraryFiles.filter((f) => !used.has(f))
      )
    }

    const models = await voices.list().catch(() => [])
    const voiceItems = models
      .filter((m) => m.installed)
      .map((m) => ({
        id: m.id,
        name: m.name,
        ...spaceOf(take(voiceFiles, join(voicesFolder, m.id))),
      }))
    add(
      {
        id: "voices",
        section: "models",
        name: "Voices on this Mac",
        safety: "again",
        path: voicesFolder,
        about: "Voice models you downloaded. You can download them again.",
        items: voiceItems.sort((a, b) => b.size - a.size),
      },
      voiceFiles
    )
    add(
      {
        id: "speech",
        section: "models",
        name: "Speech recognition",
        safety: "again",
        path: speech,
        clear: "Remove",
        about:
          "Hears the words in your clips. It downloads again when it is needed.",
      },
      take(cacheFiles, speech)
    )

    add(
      {
        id: "undo",
        section: "temporary",
        name: "Extra undo copies",
        safety: "safe",
        path: undo,
        clear: "Clear",
        about:
          "Made by the renderer after every change. Your earlier versions are kept with each video, not here.",
      },
      take(cacheFiles, undo)
    )
    add(
      {
        id: "renders",
        section: "temporary",
        name: "Finished exports and previews",
        safety: "safe",
        path: exportsFolder,
        clear: "Clear",
        about:
          "Copies that make the next export and the iPhone preview faster. The movies you saved stay.",
      },
      take(
        profileFiles,
        join(exportsFolder, "renders"),
        join(exportsFolder, "previews")
      )
    )
    add(
      {
        id: "compiled",
        section: "temporary",
        name: "Prepared program code",
        safety: "safe",
        path: join(caches, "node-compile-cache"),
        clear: "Clear",
        about: "Helps the tools start faster. It is made again by itself.",
      },
      take(cacheFiles, join(caches, "node-compile-cache"))
    )
    add(
      {
        id: "leftovers",
        section: "temporary",
        name: "Leftovers from stopped work",
        safety: "safe",
        path: old[0] ?? temp,
        clear: "Clear",
        about: "Temporary files older than a day that nothing uses.",
      },
      oldFiles
    )

    add(
      {
        id: "settings",
        section: "app",
        name: "Settings and app data",
        safety: "keep",
        path: profile,
        about:
          "Your choices, connections, paired iPhone, drafts and the tools for rendering.",
      },
      profileFiles.filter((f) => !used.has(f))
    )
    if (appFolder)
      add(
        {
          id: "app",
          section: "app",
          name: "Cast Rapid itself",
          safety: "keep",
          path: appFolder,
          about: "The app with its looks, shots, effects, fonts and tools.",
        },
        appFiles
      )

    const everything = [
      ...libraryFiles,
      ...profileFiles,
      ...voiceFiles,
      ...appFiles,
      ...oldFiles,
      ...(caches.startsWith(profile + sep) ? [] : cacheFiles),
    ]
    return {
      at: Date.now(),
      size: spaceOf(everything).size,
      safe: items
        .filter((i) => i.safety === "safe")
        .reduce((n, i) => n + i.frees, 0),
      disk: disk && {
        free: disk.bavail * disk.bsize,
        total: disk.blocks * disk.bsize,
      },
      items: items.filter(
        (i) => i.size || ["videos", "settings"].includes(i.id)
      ),
    }
  }

  function idle() {
    if (busy()) throw Error("Wait until the running work is finished.")
  }
  // Only what the app makes again by itself is deleted right away.
  async function clear(id) {
    idle()
    const folders = await clearable(id)
    const before = spaceOf((await Promise.all(folders.map(filesIn))).flat())
    for (const path of folders) {
      const info = await fs.lstat(path).catch(() => null)
      if (!info || info.isSymbolicLink()) continue
      await fs.rm(path, { recursive: true, force: true })
    }
    return before.frees
  }
  async function clearAll() {
    idle()
    let freed = 0
    for (const id of ["undo", "renders", "compiled", "leftovers"])
      freed += await clear(id)
    return freed
  }
  async function pathOf(id, item) {
    if (id === "strays" || id === "videos") {
      const library = getLibrary()
      const path =
        id === "videos"
          ? library?.records.get(item)?.dir
          : (await strays()).find((s) => s.id === item)?.path
      if (item && path) return path
    }
    const found = (await overview()).items.find((i) => i.id === id)
    if (!found) throw Error("This is no longer there.")
    return found.path
  }
  async function trashStray(id) {
    const stray = (await strays()).find((s) => s.id === id)
    if (!stray) throw Error("This folder is no longer there.")
    idle()
    await trash(stray.path)
  }
  async function removeVoice(id) {
    idle()
    if (!(await voices.list()).some((m) => m.id === id && m.installed))
      throw Error("This voice is no longer there.")
    await voices.remove(id)
  }
  return { overview, clear, clearAll, pathOf, strays, trashStray, removeVoice }
}

module.exports = { createStorage, filesIn, spaceOf }
