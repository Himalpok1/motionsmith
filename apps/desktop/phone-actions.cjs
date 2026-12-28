// What a paired iPhone can do besides chatting. Each action is written out, so
// a phone can only reach these. Three things stay on the Mac on purpose:
// agent permissions can't be changed, API keys can't be sent or read, and
// nothing here opens apps, folders or Terminal.
const { randomUUID } = require("node:crypto")
const { progress } = require("./progress.cjs")
const { threadFor } = require("./agent-workspace.cjs")

const text = (value, max, label) => {
  if (typeof value !== "string" || value.length > max)
    throw Error("Check the " + label + ".")
  return value.trim()
}
const wav = (bytes) =>
  new Response(bytes, { headers: { "Content-Type": "audio/wav" } })

const { slow } = require("./edits.cjs")
const { mediaName } = require("./projects.cjs")

// The settings window shows these as words. A phone gets a fixed code.
const signIn = (status) =>
  ({ "Signed in": "in", "Sign in": "out" })[status] ?? "unknown"

function actions({
  desk,
  recordOf,
  preferences,
  tell,
  attachments,
  touch,
  uploads,
}) {
  const { call, jobs } = desk
  const downloads = new Map()
  const agent = () => {
    const chosen = preferences()
    if (!chosen) throw Error("Cast Rapid is still starting. Try again.")
    const { provider, model, reasoning } = chosen
    return { provider, model, effort: reasoning?.effort ?? "" }
  }
  // The window keeps its own copy of the library, styles and media.
  // One video is sent on its own. The rest needs the whole library again.
  const refresh = (result = {}, id, part) => {
    if (id) tell("refreshVideo", id)
    else tell("refresh", "")
    touch(id, true, part)
    return result
  }
  const idle = (id) => {
    if (jobs.has(id)) throw Error("Wait for this video to finish.")
  }
  async function change(id, patch) {
    const { video } = await recordOf(id)
    idle(id)
    await call("save", { ...video, ...patch }, {})
    return refresh({}, id)
  }
  const files = (body) => {
    const found = attachments(body)
    return {
      ...found,
      names: found.assets.map(({ id, name }) => ({ id, name })),
    }
  }

  return {
    // Videos
    rename: ({ id, title }) => {
      const next = text(title, 200, "name")
      if (!next) throw Error("Write a name first.")
      return change(id, { title: next })
    },
    move: ({ id, project }) =>
      change(id, { project: text(project, 80, "project") }),
    renameThread: async ({ id, threadId, title }) => {
      const { video } = await recordOf(id)
      const threadTitle = text(title, 200, "name")
      if (!threadTitle) throw Error("Write a name first.")
      if (!threadFor(video, threadId)) throw Error("That thread is gone.")
      return change(
        id,
        threadId === id
          ? { threadTitle }
          : {
              threadId,
              threads: video.threads.map((t) =>
                t.id === threadId ? { ...t, threadTitle } : t
              ),
            }
      )
    },
    suggestName: async ({ id, threadId = id }) => {
      await recordOf(id)
      const { provider, model } = agent()
      const found = await desk.suggestTitle({
        id,
        threadId,
        provider,
        model: provider === "api" ? model : "",
        video: true,
        thread: false,
      })
      touch(id)
      return { named: !!found }
    },
    variation: async ({ id }) => {
      await recordOf(id)
      const video = await call("variation", id)
      progress(video.id, { created: video, released: true })
      return { id: video.id }
    },
    sample: async () => {
      const video = await call("sample")
      progress(video.id, { created: video, released: true })
      return { id: video.id }
    },
    trashVideo: async ({ id }) => {
      await recordOf(id)
      await call("trashVideo", id)
      return refresh({}, id)
    },
    archive: async ({ id, on }) => {
      await recordOf(id)
      idle(id)
      tell(on ? "archive" : "restore", id)
      return {}
    },
    // Messages that wait for the agent's next turn
    queued: async ({ id, index, text: words, change: action }) => {
      const job = jobs.get(id)
      if (action === "read") {
        // Everything on the message, so the phone can hold on to it before the
        // message leaves the queue.
        const { messages } = job?.thread ?? { messages: [] }
        const message = messages[messages.length - job?.state.queued + index]
        if (!(index >= 0) || !message || message.text !== words)
          throw Error("That message was already sent.")
        const items = await Promise.all(
          message.assets.map(async (asset, n) => ({
            upload: await attachments.keep(
              asset,
              n === 0 ? message.targets : undefined
            ),
            name: asset.name,
            mime:
              asset.mime ??
              (asset.style
                ? "motionsmith/style"
                : asset.range
                  ? "motionsmith/moment"
                  : asset.scope
                    ? "motionsmith/" + asset.scope.kind
                    : undefined),
            reference: asset.reference === true,
            note: asset.note ?? "",
          }))
        )
        return { text: message.text, brief: message.brief ?? "", items }
      }
      const done = await job?.changeQueued?.({
        inputId: job.state.inputId,
        index,
        text: words,
        action,
      })
      if (!done) throw Error("That message was already sent.")
      touch(id)
      return {}
    },

    recover: async ({ id, threadId = id }) => {
      await recordOf(id)
      await call("recoverConversation", id, threadId)
      return refresh({}, id)
    },
    // Files a saved draft still counts on, and which of them are gone.
    uploads: ({ tokens }) => ({
      gone: (Array.isArray(tokens) ? tokens : []).filter(
        (token) => !uploads.has(token)
      ),
    }),

    // Projects and media
    media: async () => ({ pools: await call("pools") }),
    createProject: async ({ name }) => {
      const project = text(name, 80, "name")
      if (!project) throw Error("Write a name first.")
      if (desk.getLibrary().pools.has(project))
        throw Error("There is already a project with this name.")
      await call("pool", { project, items: [] }, {})
      return refresh()
    },
    renameProject: async ({ name, next }) => {
      await call("changeProject", name, text(next, 80, "name"))
      return refresh()
    },
    trashProject: async ({ name }) => {
      await call("changeProject", name, null)
      return refresh()
    },
    archiveProject: ({ name, on }) => {
      tell(on ? "archiveProject" : "restoreProject", text(name, 80, "name"))
      return {}
    },
    addMedia: async ({ project = "", uploads }) => {
      const { sources, assets, finish } = attachments(uploads)
      const pools = await call(
        "pool",
        {
          project,
          items: assets.map(({ id, name, mime }) => ({ id, name, mime })),
        },
        sources
      )
      await finish()
      return refresh({ pools }, undefined, "media")
    },
    changeMedia: async ({ project = "", ids, to, title, copy }) => {
      const pools = await call("changeMedia", project, ids, {
        to: to === undefined ? project : to,
        ...(title !== undefined && { title }),
        ...(copy === true && { copy }),
      })
      return refresh({ pools }, undefined, "media")
    },
    trashMedia: async ({ project = "", media }) =>
      refresh(
        { pools: await call("trashMedia", project, media) },
        undefined,
        "media"
      ),

    // Styles
    styles: async () => {
      const own = await call("styles")
      const names = new Set(own.map((s) => s.name.toLowerCase()))
      return {
        styles: [
          ...own,
          ...(await call("looks"))
            .filter((s) => !names.has(s.name.toLowerCase()))
            // A built-in direction is long, and only the agent reads it.
            .map(({ detail, ...s }) => ({ ...s, detail: "" })),
        ],
      }
    },
    saveStyle: async ({ style, uploads }) => {
      const old =
        style.id && (await call("styles")).find((s) => s.id === style.id)
      if (style.id && !old) throw Error("This style is no longer there.")
      // Compare with the version the phone opened, not with the newest one.
      const version = style.version === undefined ? old?.version : style.version
      const { sources, assets, finish } = attachments(uploads)
      const title = text(style.title, 60, "name")
      const name =
        old?.name ??
        title
          .replace(/\s+/g, "-")
          .replace(/[^\p{L}\p{N}_-]/gu, "")
          .slice(0, 48)
      const saved = await call(
        "style",
        {
          ...(old && {
            id: old.id,
            version: version ?? "",
            exact: true,
            cover: "keep",
          }),
          name,
          displayName: title,
          detail: text(style.detail, 100000, "instructions"),
          summary: text(style.summary ?? "", 300, "summary"),
          project: old?.project,
          look: old?.look,
          sample: old?.sample,
          removed: Array.isArray(style.removed) ? style.removed : [],
          assets: assets.map((a) => ({ ...a, reference: true, note: "" })),
          ...(style.videoId && {
            originVideo: style.videoId,
            cover: "cut",
          }),
        },
        sources
      )
      await finish()
      return refresh({ id: saved?.id }, undefined, "styles")
    },
    moveStyle: async ({ id, project }) => {
      await call("changeStyle", id, text(project, 80, "project"))
      return refresh({}, undefined, "styles")
    },
    trashStyle: async ({ id }) => {
      if (typeof id !== "string") throw Error("Choose a style.")
      await call("changeStyle", id, null)
      return refresh({}, undefined, "styles")
    },
    ideas: async ({ id, threadId, fresh }) => {
      await recordOf(id)
      const ideas = await desk.review(
        id,
        fresh === true ? agent() : undefined,
        threadId
      )
      return { ideas }
    },
    saveIdea: async ({ id, threadId, key }) => {
      const idea = (await desk.review(id, undefined, threadId)).find(
        (s) => s.key === key
      )
      if (!idea) throw Error("This suggestion has changed. Look again.")
      if (idea.operation === "remove")
        await call("removeSuggestedStyle", id, key)
      else
        await call(
          "style",
          {
            id: idea.id,
            version: idea.version,
            name: idea.name,
            displayName: idea.displayName,
            detail: idea.detail,
            summary: idea.summary,
            project: idea.project,
            look: idea.look,
            sample: idea.sample,
            assets: [],
            proposal: { videoId: id, key },
          },
          {}
        )
      return refresh({}, undefined, "styles")
    },
    dismissIdea: async ({ id, key }) => {
      await call("dismissStyleSuggestion", id, key)
      return {}
    },

    // Assets
    assets: () => call("styleAssets"),
    saveAsset: async ({ asset, uploads }) => {
      const { sources, names, finish } = files(uploads)
      const saved = await call(
        "saveStyleAsset",
        {
          id: asset.id,
          name: asset.name,
          kind: asset.kind,
          style: asset.style,
          summary: asset.summary,
          notes: asset.notes,
          files: [
            ...(asset.files ?? []).map(({ id, name }) => ({ id, name })),
            ...names.map((f) => ({ ...f, file: f.name })),
          ],
        },
        sources
      )
      await finish()
      touch(undefined, false, "styles")
      return { id: saved.id }
    },
    trashAsset: async ({ id }) => {
      await call("removeStyleAsset", id)
      touch(undefined, false, "styles")
      return {}
    },
    restoreAsset: async ({ id }) => {
      await call("restoreStyleAsset", id)
      touch(undefined, false, "styles")
      return {}
    },
    drawAsset: async (body) => ({
      id: await call(
        "drawStyleAsset",
        {
          assetId: body.assetId,
          name: body.name,
          kind: body.kind,
          style: body.style,
          request: body.request,
          versions: body.versions,
        },
        agent()
      ),
    }),
    stopDrawing: async ({ id }) => {
      await call("stopDrawing", id)
      return {}
    },

    // Audio
    voices: async () => ({ voices: await call("voices") }),
    usualVoice: async ({ id }) => {
      await call("usualVoice", text(id, 300, "voice"))
      return {}
    },
    voiceModels: async () => ({
      ...(await call("voiceModels")),
      downloads: Object.fromEntries(downloads),
      services: await desk.voiceServices().list(),
    }),
    downloadVoices: async ({ id }) => {
      if (downloads.get(id)?.percent !== undefined) return {}
      downloads.set(id, { percent: 0 })
      // This takes minutes. The phone asks how far it is.
      void desk
        .downloadVoices(id, (percent) => downloads.set(id, { percent }))
        .then(() => downloads.delete(id))
        .catch((error) => downloads.set(id, { error: error.message }))
      return {}
    },
    stopVoiceDownload: async ({ id }) => {
      await call("stopVoiceDownload", id)
      return {}
    },
    removeVoices: async ({ id }) => {
      await call("removeVoices", id)
      return {}
    },
    voiceModel: async ({ id, model }) => {
      // Only the model. A key is entered on the Mac.
      await desk.voiceServices().save(id, { model })
      return {}
    },
    voiceSample: async ({ voice, speed = 1, text: words, delivery, take }) =>
      wav(
        await call(
          "voiceSample",
          text(voice, 300, "voice"),
          Number(speed),
          text(words, 600, "text"),
          { delivery, take }
        )
      ),

    // Storyboard
    storyboard: async ({ id }) => {
      await recordOf(id)
      return { state: await call("storyboard", id) }
    },
    saveStoryboard: async ({ id, board, key }) => {
      await recordOf(id)
      // An iPhone app from before directions sends a storyboard without them.
      const now = (await call("storyboard", id))?.board
      const kept = (next, old) =>
        old?.direction && next && !("direction" in next)
          ? { ...next, direction: old.direction }
          : next
      const whole = kept(board, now)
      const state = await call(
        "saveStoryboard",
        id,
        Array.isArray(whole?.scenes)
          ? {
              ...whole,
              scenes: whole.scenes.map((s) =>
                kept(
                  s,
                  now?.scenes.find((old) => old.id === s?.id)
                )
              ),
            }
          : whole,
        key
      )
      return refresh({ state }, id)
    },
    hearScene: async ({ id, scene }) => {
      await recordOf(id)
      return wav(await call("hearScene", id, scene))
    },

    // The small movie the phone plays instead of drawing the cut itself.
    preview: async ({ id, wait }) => {
      await recordOf(id)
      return desk.previews.ask(id, wait === true ? 20000 : 0)
    },

    // Timeline
    timeline: async ({ id }) => {
      await recordOf(id)
      return call("timeline", id)
    },
    edit: async ({ id, change: edit }) => {
      await recordOf(id)
      if (
        !edit ||
        typeof edit !== "object" ||
        typeof edit.revision !== "string"
      )
        throw Error("Cast Rapid couldn’t read that.")
      const effects = slow(edit)
      const result = await call(effects ? "processClip" : "timeline", id, edit)
      if (!effects)
        progress(id, {
          released: true,
          preview: result.preview,
          processed: true,
        })
      // The new clips come along, so the phone doesn't have to ask again.
      return {
        selectedId: result.selectedId,
        timeline: await call("timeline", id),
      }
    },
    peaks: async ({ id, media }) => {
      await recordOf(id)
      const all = await call("peaks", id, media)
      const step = Math.max(1, Math.ceil(all.length / 1600))
      const peaks = []
      for (let i = 0; i < all.length; i += step)
        peaks.push(Math.max(...all.slice(i, i + step)))
      return { peaks }
    },
    transcript: async ({ id, media }) => {
      await recordOf(id)
      if (!(await call("voiceModels")).hears)
        throw Error(
          "Your Mac needs the hearing model first. Download it under Audio."
        )
      return { words: await desk.transcribe(id, media, () => {}) }
    },
    subtitles: async ({ id, track, format }) => {
      await recordOf(id)
      if (!["srt", "vtt"].includes(format)) throw Error("Choose a format.")
      const { clips } = await call("timeline", id)
      return {
        text: require("./timeline.cjs").subtitles(clips, track, format),
      }
    },

    // Settings
    settings: async () => {
      const chosen = preferences()
      return {
        storage: chosen?.storage,
        root: chosen?.root,
        theme: chosen?.theme,
        tools: await call("tools"),
      }
    },
    signedIn: async () => ({
      codex: signIn(await desk.authStatus("Codex")),
      claude: signIn(await desk.authStatus("Claude Code")),
    }),
    setAgent: ({ provider, model, effort }) => {
      const chosen = preferences()
      if (provider !== undefined) {
        if (!["codex", "claude", "api"].includes(provider))
          throw Error("Choose an available agent.")
        tell("provider", provider)
      }
      if (model !== undefined) {
        const known = [...(chosen?.choices ?? []), ...(chosen?.older ?? []), ""]
        if (!known.includes(model)) throw Error("Choose an available model.")
        tell("model", model)
      }
      if (effort !== undefined) {
        if (!["", ...(chosen?.reasoning?.options ?? [])].includes(effort))
          throw Error("Choose an available effort.")
        tell("effort", effort)
      }
      return {}
    },
    theme: ({ value }) => {
      if (!["system", "light", "dark"].includes(value))
        throw Error("Choose an appearance.")
      tell("theme", value)
      return {}
    },
    storage: ({ action, value = "", ids }) => {
      if (
        ![
          "refresh",
          "clear",
          "keep",
          "days",
          "download",
          "release",
          "forget",
          "cancel",
        ].includes(action)
      )
        throw Error("Unknown request.")
      if (action === "clear") {
        // The window wants names with commas between them.
        if (!Array.isArray(ids) || !ids.every((i) => mediaName.test(i)))
          throw Error("Choose the downloads to clear.")
        tell("storage.clear", ids.join(","))
        return { asked: ids.length }
      }
      tell("storage." + action, text(value, 20000, "download"))
      return {}
    },
    // Fetches a video from a link, ready to attach like an upload.
    link: async ({ url }) => {
      if (!/^https?:\/\/\S+$/i.test(url ?? "")) throw Error("Check the link.")
      const asset = await desk.download(randomUUID(), url)
      return { upload: await attachments.keep(asset), name: asset.name }
    },
  }
}
module.exports = { actions, signIn }
