import { get, set } from "idb-keyval"
import {
  samples,
  type Style,
  type Asset,
  type Message,
  type LocalFolder,
} from "./prompt"

import type {
  AssetDrawing,
  AssetInput,
  DrawingInput,
  StyleAsset,
} from "./assets"

import type { HelperState, StorageOverview, UsageReport } from "./figures"

export type DownloadItem = {
  id: string
  name: string
  url: string
  size: number
  inUse: boolean
  keep: boolean
  present: boolean
}
export type MenuItem = {
  header?: boolean
  label: string
  sublabel?: string
  toolTip?: string
  id?: string
  checked?: boolean
  enabled?: boolean
  children?: MenuItem[]
}
export type Provider = "codex" | "claude" | "api"
export type ConnectionModel = {
  id: string
  vision?: boolean
  tools?: boolean
  contextLength?: number
  efforts?: string[]
}
export type Connection = {
  id: string
  name: string
  format: "openai" | "anthropic"
  auth: "bearer" | "x-api-key" | "none"
  baseURL: string
  models: ConnectionModel[]
  hasKey: boolean
  headerNames: string[]
  local: boolean
}
// What the form sends. A blank key on a saved connection keeps the old one.
export type ConnectionInput = {
  id?: string
  name: string
  format: Connection["format"]
  auth: Connection["auth"]
  baseURL: string
  key?: string
  headers?: Record<string, string>
  models?: ConnectionModel[]
}
export type Voice = {
  id: string
  name: string
  language: string
  // Set for the better voices that people install in System Settings.
  quality: string
  // Set for voices from a model that the app downloaded.
  engine?: string
  // The connection a voice belongs to. Voices on the Mac have none.
  source?: string
  local?: boolean
  // The service that a cloud voice belongs to.
  cloud?: string
  // It can be told how to say a line.
  delivery?: boolean
  // It follows directions in plain words, not only the ones on the list.
  directs?: boolean
  // It says the same line a little differently each time.
  varies?: boolean
  // The voice that new videos start with.
  usual?: boolean
}
export type VoiceHow = {
  delivery?: string
  direction?: string
  take?: number
}
export type VoiceModel = {
  id: string
  name: string
  about: string
  licence: string
  note: string
  link: string
  size: number
  voices: number
  languages: number
  sample: string
  installed: boolean
  unavailable?: string
}
export type VoiceService = {
  id: string
  name: string
  about: string
  // Where people get a key.
  keys: string
  models: { id: string; name: string }[]
  model?: string
  delivery: boolean
  directs: boolean
  connected: boolean
  voices: number
}
export type Scene = {
  id: string
  say: string
  show: string
  // Used when nobody speaks in the scene. Otherwise the voice decides.
  seconds?: number
  // Set when this scene is drawn in another look than the rest of the video.
  look?: string
  // Shots, effects and formats this scene is made with, by name.
  use?: string[]
  // Set when someone else says this scene, or says it another way.
  voice?: string
  delivery?: string
  // How to say it, in plain words.
  direction?: string
  take?: number
}
export type Storyboard = {
  title: string
  // The main look. Scenes without their own look follow it.
  look: string
  voice: string
  speed: number
  delivery?: string
  // Who is speaking and in what mood, for the whole video.
  direction?: string
  // Seconds of quiet between two spoken scenes.
  pause?: number
  // From 0 to 1. Unset is full volume.
  volume?: number
  // How to say names that the voice gets wrong.
  pronunciation?: { word: string; say: string }[]
  width: number
  height: number
  scenes: Scene[]
}
export type StoryboardState = {
  board: Storyboard
  key: string
  approved: boolean
  duration: number
  seconds: number[]
}
export type StyleSuggestion = Style & {
  operation: "create" | "update" | "remove"
  requestedName?: string
  requestedProject?: string
  key: string
  videoId: string
  reason: string
  updated: number
  proposal: { videoId: string; key: string }
}
export type PreviewAgent = { provider: Provider; model: string; effort: string }
export type ModelSettings = Record<
  "codex" | "claude",
  { model: string; effort: string }
> & {
  models: { slug: string; levels: string[]; defaultEffort: string }[]
  connections?: Connection[]
  claudeModels?: {
    slug: string
    resolved: string
    older: boolean
    levels: string[]
  }[]
}
export type PlanLimit = { label: string; used: number; resetsAt?: number }
export type InputMode = "steer" | "queue"
export type QueueAction = "steer" | "edit" | "remove"
export type Progress = {
  named?: { threadId: string; title?: string; threadTitle?: string }
  threadId?: string
  ownerId?: string
  released?: boolean
  batchRequest?: boolean
  created?: Video
  workers?: {
    id: string
    label: string
    status: "starting" | "running" | "completed" | "failed" | "stopped"
    activity?: string
  }[]
  inputId?: string
  queued?: number
  conversation?: Message[]
  continuing?: boolean
  plan?: { step: string; status: "pending" | "inProgress" | "completed" }[]
  started?: number
  steps?: {
    id: string
    label: string
    detail?: string
    started: number
    ended?: number
    failed?: boolean
  }[]
  tokens?: number
  contextSize?: number
  limits?: PlanLimit[] | string
  resolvedModel?: string
  provider: Provider
  waiting?: boolean
  processing?: boolean
  processed?: boolean
  processingError?: string
  exporting?: boolean
  preparing?: boolean
  exported?: string
  exportError?: string
  percent?: number
  activity?: string
  retryStatus?: string
  text?: string
  approval?: string
  requestId?: string
  // Set when the request can be allowed for the rest of the thread.
  rules?: string[]
  questions?: {
    question: string
    isSecret?: boolean
    options?: { label: string; description?: string }[]
  }[]
  message?: Message
  error?: string
  preview?: Partial<Video>
}
export type Thread = {
  // A line of the saved conversation can't be read. Nothing is added to it
  // until someone recovers the rest.
  damaged?: { line: number; count: number }
  threadTitle?: string
  id: string
  messages: Message[]
  time: number
}
export type Video = Thread & {
  threads?: Thread[]
  revision?: string
  title: string
  project: string
  duration?: number
  width?: number
  height?: number
  generated?: string
}
export type MediaChange = {
  to: string | null
  title?: string
  restore?: boolean
  copy?: boolean
  sourceVideo?: string
}
export type Pool = { key: string; project: string; items: Asset[] }
type Library = {
  pools: Pool[]
  videos: Video[]
  root: string
  warnings: string[]
}
// Someone signed in to share styles.
export type Member = {
  login: string
  admin: boolean
  waiting: number
  styles: Style[]
}

declare global {
  interface Window {
    chop: {
      styleChat(
        action: "open" | "reset" | "stop"
      ): Promise<import("./StyleChat").Chat>
      styleChat(action: "retry" | "draw", agent: PreviewAgent): Promise<void>
      styleChat(
        action: "edit",
        change: import("./StyleChat").DraftChange
      ): Promise<void>
      styleChat(action: "removeReference", id: string): Promise<void>
      styleChat(
        action: "update",
        agent: PreviewAgent,
        id: string
      ): Promise<import("./StyleChat").Chat>
      styleChat(action: "separate"): Promise<import("./StyleChat").Chat>
      sendStyleChat(
        input: {
          text: string
          links: string[]
          files: { id: string; name: string; mime?: string }[]
          agent: PreviewAgent
        },
        files: Record<string, File | string>
      ): Promise<import("./StyleChat").Chat>
      saveStyleChat(input: {
        project?: string
        picture?: string
      }): Promise<Style>
      onStyleChat(
        callback: (chat: import("./StyleChat").Chat) => void
      ): () => void
      restart(): void
      glass?(
        rect: {
          x: number
          y: number
          width: number
          height: number
          radius: number
          dark: boolean
          search?: {
            id: string
            label: string
            placeholder: string
            value: string
            maxLength?: number
            focused: boolean
            revision: number
          }
        } | null
      ): Promise<boolean>
      updateSearch(change: {
        id: string
        value: string
        revision: number
        focus: boolean
      }): void
      onSearch(
        listener: (
          id: string,
          edit: { value: string; revision: number; focus?: boolean }
        ) => void
      ): () => void
      menu(items: MenuItem[]): Promise<string | null>
      folders(files?: File[]): Promise<LocalFolder[]>
      fileIdentity(file: File): string
      transcribe(
        id: string,
        media: string,
        progress: (percent: number | null) => void
      ): Promise<{ text: string; start: number; end: number }[]>
      stopSpeech(id: string): Promise<void>
      voices(): Promise<Voice[]>
      // Resolves to false when the user stops it.
      downloadVoices(
        id: string,
        progress: (percent: number) => void
      ): Promise<boolean>
      stopVoiceDownload(id: string): Promise<void>
      removeVoices(id: string): Promise<void>
      voiceModels(): Promise<{ models: VoiceModel[]; hears: boolean }>
      // An empty id goes back to the best voice on this Mac.
      usualVoice(id: string): Promise<void>
      voiceServices(): Promise<VoiceService[]>
      voiceServices(
        action: "save",
        id: string,
        input: { key?: string; model?: string }
      ): Promise<VoiceService>
      voiceServices(action: "remove", id: string): Promise<void>
      voiceSettings(): Promise<void>
      voiceSample(
        voice: string,
        speed: number,
        text: string,
        how?: VoiceHow
      ): Promise<ArrayBuffer>
      hearScene(id: string, scene: string): Promise<ArrayBuffer>
      storyboard(id: string): Promise<StoryboardState | null>
      saveStoryboard(
        id: string,
        board: Storyboard,
        base: string
      ): Promise<StoryboardState>
      // Resolves to null when the user stops it.
      recordStoryboard(
        id: string,
        key: string,
        progress?: (done: number, total: number) => void
      ): Promise<StoryboardState | null>
      variation(id: string): Promise<Video>
      video(id: string): Promise<Video | null>
      recoverConversation(id: string, threadId: string): Promise<Video>
      lastExport(
        id: string,
        action?: "play" | "reveal"
      ): Promise<{ current: boolean; name: string } | null>
      peaks(id: string, media: string): Promise<number[]>
      subtitles(id: string, track: number, format: string): Promise<boolean>
      timeline(id: string): Promise<import("./Review").Timeline>
      timeline(
        id: string,
        change: import("./Review").Change
      ): Promise<{ preview: Partial<Video>; selectedId?: string }>
      exportVideo(id: string): Promise<boolean>
      pools(): Promise<Pool[]>
      changeProject(name: string, next: string | null): Promise<Pool[]>
      showProject(name: string): Promise<string>
      trashVideo(id: string): Promise<void>
      changeStyle(id: string, next: string | null): Promise<void>
      styleAssets(): Promise<{
        assets: StyleAsset[]
        drawings: AssetDrawing[]
      }>
      onStyleAssets(callback: () => void): () => void
      saveStyleAsset(
        asset: AssetInput,
        files: Record<string, File>
      ): Promise<StyleAsset>
      removeStyleAsset(id: string): Promise<void>
      restoreStyleAsset(id: string): Promise<StyleAsset>
      showStyleAsset(id: string): Promise<void>
      // Resolves when the drawing has started, with its id.
      drawStyleAsset(input: DrawingInput, agent: PreviewAgent): Promise<string>
      stopDrawing(id: string): Promise<void>
      trashMedia(name: string, media: string): Promise<Pool[]>
      changeMedia(
        name: string,
        ids: string[],
        action: MediaChange
      ): Promise<Pool[]>
      mediaDetails(
        name: string,
        project: string,
        projects: string[]
      ): Promise<MediaChange | null>
      pool(
        project: string,
        items: { name: string; mime: string; id: string }[],
        files: Record<string, File | string>
      ): Promise<Pool[]>
      styles(): Promise<Style[]>
      looks(): Promise<Style[]>
      styleImage(id: string, media: string): Promise<ArrayBuffer>
      styleSuggestions(
        videoId: string,
        refresh?: PreviewAgent,
        threadId?: string
      ): Promise<StyleSuggestion[]>
      connections(action?: "list"): Promise<Connection[]>
      connections(
        action: "discover"
      ): Promise<
        { name: string; baseURL: string; models: number; locked?: boolean }[]
      >
      connections(
        action: "models",
        input: ConnectionInput
      ): Promise<ConnectionModel[]>
      connections(
        action: "test",
        input: ConnectionInput,
        model: string
      ): Promise<{ tools: boolean; vision: boolean }>
      connections(action: "save", input: ConnectionInput): Promise<Connection>
      connections(action: "remove", id: string): Promise<void>
      cancelStyleSuggestions(videoId: string): Promise<void>
      dismissStyleSuggestion(videoId: string, key: string): Promise<void>
      removeSuggestedStyle(videoId: string, key: string): Promise<void>
      illustrate(
        id: string,
        version: string,
        agent: PreviewAgent
      ): Promise<string>
      saveArtwork(id: string, version: string, png: string): Promise<string>
      dashboard(action: "usage"): Promise<UsageReport>
      dashboard(action: "storage"): Promise<StorageOverview>
      dashboard(action: "clear", id: string): Promise<number>
      dashboard(action: "clearAll"): Promise<number>
      dashboard(action: "trashStray" | "removeVoice", id: string): Promise<void>
      dashboard(action: "reveal", id: string, item?: string): Promise<string>
      helper(
        action: "view" | "look" | "stop" | "showHidden" | "reset"
      ): Promise<HelperState>
      helper(
        action: "check" | "retry",
        agent: PreviewAgent
      ): Promise<HelperState>
      helper(
        action: "send",
        agent: PreviewAgent,
        text: string
      ): Promise<HelperState>
      helper(
        action: "act" | "undo" | "dismiss",
        key: string
      ): Promise<HelperState>
      onHelper(callback: (state: HelperState) => void): () => void
      community(action: "me"): Promise<Member | null>
      community(
        action: "list",
        query: { search: string; page: number }
      ): Promise<{ styles: Style[]; more: boolean }>
      community(action: "queue"): Promise<Style[]>
      community(action: "style", id: string): Promise<Style>
      community(action: "signIn"): Promise<{ code: string; url: string }>
      community(
        action: "finishSignIn"
      ): Promise<"done" | "denied" | "expired" | "stopped">
      community(action: "cancelSignIn" | "signOut" | "leave"): Promise<void>
      community(
        action: "clip",
        id: string
      ): Promise<{ token: string; src: string } | null>
      community(
        action: "share",
        input: {
          id: string
          title: string
          summary: string
          detail: string
          links: string[]
          images: string[]
          clip?: string
          agreed: boolean
        }
      ): Promise<{ id: string }>
      community(action: "withdraw", id: string): Promise<void>
      community(
        action: "decide",
        input: { id: string; version: string; approve: boolean; note?: string }
      ): Promise<{ id: string }>
      community(
        action: "add",
        style: { id: string; version: string }
      ): Promise<Style>
      saveStyle(
        style: Style,
        files: Record<string, File | string>
      ): Promise<Style>
      downloadStorage(options: {
        root: string
        action: string
        ids: string[]
        days: number
        drafts: Partial<Asset>[]
      }): Promise<DownloadItem[]>
      download(id: string, url: string): Promise<Partial<Asset>>
      cancelDownload(id: string): Promise<void>
      poster(id: string, revision: string): Promise<string | undefined>
      openLink(href: string): Promise<boolean>
      output(id: string, href: string): Promise<boolean>
      models(): Promise<ModelSettings>
      suggestTitle(input: {
        id: string
        threadId: string
        provider: Provider
        model?: string
        video: boolean
        thread: boolean
      }): Promise<boolean>
      openSettings(): void
      preference(key: string, value?: string): void
      onPreference(callback: (key: string, value: string) => void): () => void
      ask(
        id: string,
        provider: Provider,
        model: string,
        effort: string,
        threadId?: string
      ): Promise<void>
      deliver(
        input: {
          id: string
          inputId: string
          mode: InputMode
          message: Message
        },
        files: Record<string, File | string>
      ): Promise<boolean>
      approve(
        id: string,
        requestId: string,
        allow: boolean | string[] | "thread"
      ): Promise<void>
      changeQueued(input: {
        id: string
        inputId: string
        index: number
        text: string
        action: QueueAction
      }): Promise<boolean>
      stop(id: string): Promise<void>
      progress(callback: (id: string, job: Progress) => void): () => void
      active(): Promise<Record<string, Progress>>
      making(id: string): Promise<Making | null>
      onMaking(
        callback: (id: string, making: Making | null) => void
      ): () => void
      authStatus(agent: string): Promise<string>
      sample(): Promise<Video>
      tools(): Promise<Record<string, boolean>>
      openTerminal(): Promise<boolean>
      open(): Promise<Library>
      choose(): Promise<boolean>
      reveal(id?: string): Promise<string>
      save(
        video: Video & { threadId?: string },
        files: Record<string, File | string>,
        migrate: boolean
      ): Promise<Video>
    }
  }
}
// What can already be seen and heard of a video that is being made.
export type Making = {
  width: number
  height: number
  duration: number
  art: { name: string; src: string }[]
  scenes: {
    id: string
    start: number
    duration: number
    say: string
    show: string
    look: string
    words: [string, number, number][]
    voice?: { src: string; start: number; duration: number }
    frame?: string
  }[]
}
export function threads(v: Video): Thread[] {
  return [v, ...(v.threads ?? [])]
}
export function allMessages(v: Video) {
  return threads(v).flatMap((t) => t.messages)
}
export function hydrate(v: Video) {
  for (const m of allMessages(v))
    for (const a of m.assets) {
      if (a.media) a.src = "chop://" + v.id + "/assets/" + a.media
      else if (a.linked) a.src = "chop://" + v.id + "/linked/" + a.id
    }
  return v
}
function serialize(m: Message, files: Record<string, File | string>) {
  return {
    ...m,
    assets: m.assets.map(({ file, folder, ...a }: Asset) => {
      if (folder) files[a.id] = folder
      if (file) {
        files[a.id] = file
        a.mime = a.mime || file.type || "application/octet-stream"
      }
      // A draft can be reassigned before the first send. Identify its original
      // library pool by stable key so the saved edit receives its own copy.
      const origin = a.src?.match(/^chop:\/\/pool\/([a-f0-9]{64})\//)?.[1]
      delete a.src
      if (origin) return { ...a, poolKey: origin }
      return a
    }),
  }
}
export function deliver(
  id: string,
  inputId: string,
  mode: InputMode,
  m: Message
) {
  const files: Record<string, File | string> = {}
  return window.chop.deliver(
    { id, inputId, mode, message: serialize(m, files) },
    files
  )
}
export async function persist(v: Video, migrate = false, threadId = v.id) {
  const files: Record<string, File | string> = {}
  const messages = v.messages.map((m) => serialize(m, files))
  return hydrate(
    await window.chop.save(
      {
        ...v,
        threadId,
        messages,
        threads: v.threads?.map((t) => ({
          ...t,
          messages: t.messages.map((m) => serialize(m, files)),
        })),
      },
      files,
      migrate
    )
  )
}
export function reassignStyles(name: string, next: string | null) {
  samples.forEach((style, i) => {
    if (style.project === name)
      samples[i] = { ...style, project: next || undefined }
  })
}
export class LibraryOpenError extends Error {}
export async function load() {
  // Older builds don't take the app lock. Check the profile before touching
  // the library with potentially unavailable preferences.
  const migrated = await get("chop.migrated.v1")
  const library = await window.chop.open().catch((cause) => {
    throw new LibraryOpenError(String(cause), { cause })
  })
  library.videos.forEach(hydrate)
  samples.splice(
    0,
    samples.length,
    ...(await window.chop.styles().catch(() => []))
  )
  // A saved style with the same name is the user's own version of a look.
  for (const look of await window.chop.looks().catch(() => []))
    if (!samples.some((s) => s.name.toLowerCase() === look.name.toLowerCase()))
      samples.push(look)
  if (!migrated) {
    const old: Video[] = (await get("chop.videos")) ?? []
    let failed = false
    for (const video of old) {
      if (library.videos.some((v) => v.id === video.id)) continue
      try {
        library.videos.push(await persist(video, true))
      } catch {
        failed = true
        library.warnings.push(video.title)
      }
    }
    if (!failed) await set("chop.migrated.v1", true)
    library.videos.sort((a, b) => b.time - a.time)
  }
  return library
}
