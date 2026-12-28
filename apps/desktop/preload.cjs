const { ipcRenderer } = require("electron")

// Keep the underlying NSVisualEffectView in the same appearance as the renderer.
window.addEventListener("DOMContentLoaded", () => {
  const root = document.documentElement
  const focus = () =>
    root.toggleAttribute("data-inactive", !document.hasFocus())
  window.addEventListener("focus", focus)
  window.addEventListener("blur", focus)
  focus()
  const sync = () =>
    ipcRenderer.send("chop:appearance", root.dataset.appearance)
  new MutationObserver(sync).observe(root, {
    attributeFilter: ["data-appearance"],
  })
  sync()
})

const { contextBridge, webUtils } = require("electron")
// Compare file handles without exposing local paths to the web page.
const identities = new Map()
// A context menu follows the pointer, even when a different button has focus.
let contextMenu = false
window.addEventListener(
  "contextmenu",
  () => {
    contextMenu = true
    setTimeout(() => {
      contextMenu = false
    }, 0)
  },
  true
)
contextBridge.exposeInMainWorld("chop", {
  // Cast Rapid draws its own flat search fields and menus. Without this
  // bridge the page never asks for the native glass that Chop puts there.
  glass: undefined,
  updateSearch: (change) => ipcRenderer.send("chop:search", change),
  onSearch: (callback) => {
    const change = (_, id, edit) => callback(id, edit)
    ipcRenderer.on("chop:search", change)
    return () => ipcRenderer.removeListener("chop:search", change)
  },
  folders: (files) =>
    ipcRenderer.invoke(
      "chop:folders",
      files?.map((file) => webUtils.getPathForFile(file))
    ),
  fileIdentity(file) {
    const path = webUtils.getPathForFile(file)
    if (!path) return ""
    if (!identities.has(path)) identities.set(path, crypto.randomUUID())
    return identities.get(path)
  },
  menu(items) {
    const el = document.activeElement
    const rect = !contextMenu && el?.closest("button")?.getBoundingClientRect()
    return ipcRenderer.invoke(
      "chop:menu",
      items,
      rect ? { x: Math.round(rect.left), y: Math.round(rect.bottom + 4) } : null
    )
  },
  transcribe: async (id, media, progress) => {
    const update = (_, video, source, percent) => {
      if (video === id && source === media) progress?.(percent)
    }
    ipcRenderer.on("chop:speechProgress", update)
    try {
      return await ipcRenderer.invoke("chop:transcribe", id, media)
    } finally {
      ipcRenderer.removeListener("chop:speechProgress", update)
    }
  },
  stopSpeech: (id) => ipcRenderer.invoke("chop:stopSpeech", id),
  voices: () => ipcRenderer.invoke("chop:voices"),
  voiceModels: () => ipcRenderer.invoke("chop:voiceModels"),
  usualVoice: (id) => ipcRenderer.invoke("chop:usualVoice", id),
  voiceServices: (action = "list", ...args) =>
    ipcRenderer.invoke("chop:voiceServices", action, ...args),
  removeVoices: (id) => ipcRenderer.invoke("chop:removeVoices", id),
  downloadVoices: async (id, progress) => {
    const update = (_, model, percent) => {
      if (model === id) progress(percent)
    }
    ipcRenderer.on("chop:voiceDownload", update)
    try {
      return await ipcRenderer.invoke("chop:downloadVoices", id)
    } finally {
      ipcRenderer.removeListener("chop:voiceDownload", update)
    }
  },
  stopVoiceDownload: (id) => ipcRenderer.invoke("chop:stopVoiceDownload", id),
  voiceSettings: () => ipcRenderer.invoke("chop:voiceSettings"),
  voiceSample: (voice, speed, text, how) =>
    ipcRenderer.invoke("chop:voiceSample", voice, speed, text, how),
  hearScene: (id, scene) => ipcRenderer.invoke("chop:hearScene", id, scene),
  storyboard: (id) => ipcRenderer.invoke("chop:storyboard", id),
  saveStoryboard: (id, board, base) =>
    ipcRenderer.invoke("chop:saveStoryboard", id, board, base),
  recordStoryboard: async (id, key, progress) => {
    const update = (_, video, done, total) => {
      if (video === id) progress?.(done, total)
    }
    ipcRenderer.on("chop:voiceProgress", update)
    try {
      return await ipcRenderer.invoke("chop:recordStoryboard", id, key)
    } finally {
      ipcRenderer.removeListener("chop:voiceProgress", update)
    }
  },
  variation: (id) => ipcRenderer.invoke("chop:variation", id),
  lastExport: (id, action) => ipcRenderer.invoke("chop:lastExport", id, action),
  authStatus: (agent) => ipcRenderer.invoke("chop:authStatus", agent),
  sample: () => ipcRenderer.invoke("chop:sample"),
  peaks: (id, media) => ipcRenderer.invoke("chop:peaks", id, media),
  subtitles: (id, track, format) =>
    ipcRenderer.invoke("chop:subtitles", id, track, format),
  timeline: (id, change) =>
    ipcRenderer.invoke(
      change?.action === "effects" ? "chop:processClip" : "chop:timeline",
      id,
      change
    ),
  exportVideo: (id) => ipcRenderer.invoke("chop:export", id),
  tools: () => ipcRenderer.invoke("chop:tools"),
  recoverConversation: (id, threadId) =>
    call("recoverConversation", id, threadId),
  video: (id) => ipcRenderer.invoke("chop:video", id),
  poster: (id, revision) => ipcRenderer.invoke("chop:poster", id, revision),
  openTerminal: () => ipcRenderer.invoke("chop:openTerminal"),
  openLink: (href) => ipcRenderer.invoke("chop:openLink", href),
  output: (id, href) => ipcRenderer.invoke("chop:output", id, href),
  suggestTitle: (input) => ipcRenderer.invoke("chop:suggestTitle", input),
  models: () => ipcRenderer.invoke("chop:models"),
  connections: (action = "list", ...args) =>
    ipcRenderer.invoke("chop:connections", action, ...args),
  openSettings: () => ipcRenderer.send("chop:settings"),
  preference: (key, value = "") =>
    ipcRenderer.send("chop:preferences", key, value),
  onPreference: (callback) => {
    const fn = (_, key, value) => callback(key, value)
    ipcRenderer.on("chop:preferences", fn)
    return () => ipcRenderer.removeListener("chop:preferences", fn)
  },
  mediaDetails: (name, project, projects) => {
    const { x, y, width, height } =
      document.activeElement.getBoundingClientRect()
    return ipcRenderer.invoke("chop:mediaDetails", {
      name,
      project,
      projects,
      x,
      y,
      width,
      height,
    })
  },
  ask: (id, provider, model, effort, threadId) =>
    ipcRenderer.invoke(
      "chop:ask",
      id,
      provider,
      localStorage.permissions || "auto",
      model,
      effort,
      threadId
    ),
  deliver: (input, files) => transfer("chop:deliver", input, files),
  changeQueued: (input) => ipcRenderer.invoke("chop:queued", input),
  stop: (id) => ipcRenderer.invoke("chop:stop", id),
  approve: (id, requestId, allow) =>
    ipcRenderer.invoke("chop:approve", id, requestId, allow),
  active: () => ipcRenderer.invoke("chop:active"),
  progress: (callback) => {
    const listener = (_, id, state) => callback(id, state)
    ipcRenderer.on("chop:progress", listener)
    return () => ipcRenderer.removeListener("chop:progress", listener)
  },
  making: (id) => ipcRenderer.invoke("chop:making", id),
  onMaking: (callback) => {
    const listener = (_, id, state) => callback(id, state)
    ipcRenderer.on("chop:making", listener)
    return () => ipcRenderer.removeListener("chop:making", listener)
  },
  open: () => ipcRenderer.invoke("chop:open"),
  restart: () => ipcRenderer.send("chop:restart"),
  choose: () => ipcRenderer.invoke("chop:choose"),
  reveal: (id) => ipcRenderer.invoke("chop:reveal", id),
  styles: () => ipcRenderer.invoke("chop:styles"),
  looks: () => ipcRenderer.invoke("chop:looks"),
  styleImage: (id, media) => ipcRenderer.invoke("chop:styleImage", id, media),
  styleSuggestions: (videoId, agent, threadId) =>
    ipcRenderer.invoke("chop:styleSuggestions", videoId, agent, threadId),
  cancelStyleSuggestions: (videoId) =>
    ipcRenderer.invoke("chop:cancelStyleSuggestions", videoId),
  removeSuggestedStyle: (videoId, key) =>
    ipcRenderer.invoke("chop:removeSuggestedStyle", videoId, key),
  dismissStyleSuggestion: (videoId, key) =>
    ipcRenderer.invoke("chop:dismissStyleSuggestion", videoId, key),
  illustrate: (id, version, agent) =>
    ipcRenderer.invoke("chop:illustrate", id, version, agent),
  saveArtwork: (id, version, png) =>
    ipcRenderer.invoke("chop:saveArtwork", id, version, png),
  styleAssets: () => ipcRenderer.invoke("chop:styleAssets"),
  onStyleAssets: (callback) => {
    const change = () => callback()
    ipcRenderer.on("chop:styleAssetsChanged", change)
    return () => ipcRenderer.removeListener("chop:styleAssetsChanged", change)
  },
  saveStyleAsset: (asset, files) =>
    transfer("chop:saveStyleAsset", asset, files),
  removeStyleAsset: (id) => ipcRenderer.invoke("chop:removeStyleAsset", id),
  restoreStyleAsset: (id) => ipcRenderer.invoke("chop:restoreStyleAsset", id),
  showStyleAsset: (id) => ipcRenderer.invoke("chop:showStyleAsset", id),
  drawStyleAsset: (input, agent) =>
    ipcRenderer.invoke("chop:drawStyleAsset", input, agent),
  stopDrawing: (id) => ipcRenderer.invoke("chop:stopDrawing", id),
  pools: () => ipcRenderer.invoke("chop:pools"),
  changeProject: (name, next) =>
    ipcRenderer.invoke("chop:changeProject", name, next),
  showProject: (name) => ipcRenderer.invoke("chop:showProject", name),
  trashVideo: (id) => ipcRenderer.invoke("chop:trashVideo", id),
  changeStyle: (id, next) => ipcRenderer.invoke("chop:changeStyle", id, next),
  trashMedia: (name, media) =>
    ipcRenderer.invoke("chop:trashMedia", name, media),
  changeMedia: (name, ids, action) =>
    ipcRenderer.invoke("chop:changeMedia", name, ids, action),
  pool: (project, items, files) =>
    transfer("chop:pool", { project, items }, files),
  saveStyle: (data, files) => transfer("chop:style", data, files),
  styleChat: (action, ...args) =>
    ipcRenderer.invoke("chop:styleChat", action, ...args),
  sendStyleChat: (input, files) => transfer("chop:styleChatSend", input, files),
  saveStyleChat: (input) => ipcRenderer.invoke("chop:saveStyleChat", input),
  onStyleChat: (callback) => {
    const change = (_, state) => callback(state)
    ipcRenderer.on("chop:styleChatChanged", change)
    return () => ipcRenderer.removeListener("chop:styleChatChanged", change)
  },
  dashboard: (action, ...args) =>
    ipcRenderer.invoke("chop:dashboard", action, ...args),
  helper: (action, ...args) =>
    ipcRenderer.invoke("chop:helper", action, ...args),
  onHelper: (callback) => {
    const change = (_, state) => callback(state)
    ipcRenderer.on("chop:helperChanged", change)
    return () => ipcRenderer.removeListener("chop:helperChanged", change)
  },
  community: (action, ...args) =>
    ipcRenderer.invoke("chop:community", action, ...args),
  downloadStorage: (options) =>
    ipcRenderer.invoke("chop:downloadStorage", options),
  download: (id, url) => ipcRenderer.invoke("chop:download", id, url),
  cancelDownload: (id) => ipcRenderer.invoke("chop:cancelDownload", id),
  save: (video, files, migrate) => transfer("chop:save", video, files, migrate),
})
async function transfer(channel, video, files, migrate = false) {
  const sources = {}
  // Native drops can be cloned directly. IndexedDB and clipboard Files may
  // have no path, so transfer bounded slices instead of one giant IPC message.
  const staged = []
  try {
    for (const [id, file] of Object.entries(files)) {
      if (typeof file === "string") {
        sources[id] = { folder: file }
        continue
      }
      const path = webUtils.getPathForFile(file)
      if (path && !migrate) {
        sources[id] = { path }
        continue
      }
      const token = await ipcRenderer.invoke("chop:begin")
      staged.push(token)
      const chunk = 4 * 1024 * 1024
      for (let offset = 0; offset < file.size; offset += chunk) {
        const bytes = await file.slice(offset, offset + chunk).arrayBuffer()
        await ipcRenderer.invoke("chop:append", token, bytes)
      }
      sources[id] = { token }
    }
    return await ipcRenderer.invoke(channel, video, sources, migrate)
  } finally {
    if (staged.length)
      await ipcRenderer.invoke("chop:discard", staged).catch(() => {})
  }
}
