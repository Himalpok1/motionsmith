// The Dashboard: what agents used, what takes up space, and the helper.
const { join } = require("node:path")
const { homedir } = require("node:os")
const usage = require("./usage.cjs")
const { createStorage } = require("./storage.cjs")
const { createHelper, performer } = require("./helper.cjs")
const { changed } = require("./progress.cjs")

function registerDashboard({
  getLibrary,
  enqueue,
  trash,
  busy,
  checkIdle,
  voiceModels,
  testing,
}) {
  const { app, BrowserWindow, ipcMain, shell } = require("electron")
  const profile = app.getPath("userData")
  usage.configure({ dir: profile })

  const titleOf = (id) => getLibrary()?.records.get(id)?.video.title
  // Tests must not read the logs of the person who runs them.
  const home = testing ? process.env.CHOP_USAGE_HOME : app.getPath("home")
  const earlier = async () => {
    const library = getLibrary()
    if (!library || !home) return
    await usage.importEarlier({
      home,
      roots: [library.root, profile],
      videoOf: usage.videoFinder(library.records),
    })
  }
  // Claude Code deletes its logs after a while, so don't wait for a visit.
  setTimeout(() => void earlier(), 30000).unref()

  const appFolder = app.isPackaged
    ? app.getAppPath().replace(/(\.app)\/.*$/, "$1")
    : undefined
  const storage = createStorage({
    profile,
    temp: testing ? join(profile, "Temporary") : app.getPath("temp"),
    caches: testing
      ? join(profile, "Media Cache")
      : process.env.HYPERFRAMES_CACHE_DIR ||
        join(homedir(), ".cache/hyperframes"),
    voicesFolder:
      process.env.MOTIONSMITH_VOICES ||
      (testing
        ? join(profile, "Voices")
        : join(homedir(), "Library/Application Support/Motionsmith Voices")),
    appFolder,
    getLibrary,
    busy,
    trash,
    voices: voiceModels,
  })
  const helper = createHelper({
    root: join(profile, "helper"),
    getLibrary,
    storage,
    testing,
    usage() {
      const { ranges } = usage.report({ titleOf })
      return Object.fromEntries(
        ranges.map(({ days, total, models, videos }) => [
          days === 1 ? "today" : `last ${days} days`,
          {
            tokens: total.tokens,
            "dollars at API prices": Math.round(total.usd * 100) / 100,
            models: models.slice(0, 6).map((m) => ({
              name: m.name,
              tokens: m.tokens,
              dollars: Math.round(m.usd * 100) / 100,
            })),
            videos: videos.map((v) => ({
              title: v.title,
              dollars: Math.round(v.usd * 100) / 100,
            })),
          },
        ])
      )
    },
    perform: performer({
      getLibrary,
      enqueue,
      storage,
      trash,
      checkIdle,
      changed({ type, id }) {
        if (type === "trashVideo") changed(id, "library")
        if (/Style$|Asset$/.test(type)) changed(undefined, "styles")
      },
    }),
    notify(state) {
      for (const w of BrowserWindow.getAllWindows())
        if (!w.isDestroyed()) w.webContents.send("chop:helperChanged", state)
    },
  })
  app.on("will-quit", () => helper.close())

  const actions = {
    async usage() {
      await earlier()
      return usage.report({ titleOf })
    },
    storage: () => storage.overview(),
    clear: (id) => storage.clear(id),
    clearAll: () => storage.clearAll(),
    trashStray: (id) => storage.trashStray(id),
    removeVoice: (id) => storage.removeVoice(id),
    async reveal(id, item) {
      const path = await storage.pathOf(id, item)
      if (!testing) shell.showItemInFolder(path)
      return path
    },
  }
  const only = (list, name) => {
    if (!Object.hasOwn(list, name)) throw Error("Unknown action")
    return list[name]
  }
  ipcMain.handle("chop:dashboard", (event, action, ...args) => {
    if (event.senderFrame !== event.sender.mainFrame)
      throw Error("Unauthorized")
    return only(actions, action)(...args)
  })
  ipcMain.handle("chop:helper", (event, action, ...args) => {
    if (event.senderFrame !== event.sender.mainFrame)
      throw Error("Unauthorized")
    return only(helper.actions, action)(...args)
  })
  return { busy: helper.busy }
}
module.exports = { registerDashboard }
