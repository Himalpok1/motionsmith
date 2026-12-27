import { createContext, useSyncExternalStore } from "react"
import { samples, type Asset, type Style } from "./prompt"
import type { PreviewAgent, Provider } from "./library"
import { names } from "./providers"
import { kindOf } from "./style-kinds"

export type AssetKind = "character" | "object" | "background" | "icon" | "other"
export const assetKinds: { id: AssetKind; one: string; many: string }[] = [
  { id: "character", one: "Character", many: "Characters" },
  { id: "object", one: "Object", many: "Objects" },
  { id: "background", one: "Background", many: "Backgrounds" },
  { id: "icon", one: "Icon", many: "Icons" },
  { id: "other", one: "Other", many: "Other" },
]
export const kindName = (kind: AssetKind) =>
  assetKinds.find((k) => k.id === kind)?.one ?? "Other"

export type StyleRef = { id?: string; name: string; title: string }
export type AssetFile = {
  id: string
  name: string
  media: string
  mime: string
  width: number
  height: number
}
// A picture that belongs to one style and can be used in any video. Its files
// are poses or versions, and the first one stands for it.
export type StyleAsset = {
  id: string
  name: string
  kind: AssetKind
  style: StyleRef
  summary: string
  notes: string
  files: AssetFile[]
  by: "user" | "drawn" | "agent"
  request?: string
  originVideo?: string
  originTitle?: string
  previous?: { files: AssetFile[] }
  created: number
  updated: number
}
export type AssetDrawing = {
  id: string
  assetId?: string
  name: string
  kind: AssetKind
  request: string
  versions: string
  style: StyleRef
  provider: Provider
  started: number
  status: "drawing" | "failed"
  error?: string
}
export type AssetInput = {
  id?: string
  name: string
  kind: AssetKind
  summary: string
  notes: string
  style: { id?: string; name: string }
  files: { id: string; name: string; file?: string }[]
}
export type DrawingInput = {
  assetId?: string
  name: string
  kind: AssetKind
  style: { id?: string; name: string }
  request: string
  versions?: string
}

export type AssetSeed = { asset?: string; create?: boolean; style?: Style }
export const ManageAssets = createContext<(seed?: AssetSeed) => void>(() => {})

/* One copy for the page, the picker, the @ menu and the chat. */

type Snapshot = { assets: StyleAsset[]; drawings: AssetDrawing[] }
let snapshot: Snapshot = { assets: [], drawings: [] }
let started = false
let request = 0
const listeners = new Set<() => void>()
async function load() {
  const current = ++request
  const next = await window.chop.styleAssets().catch(() => null)
  if (!next || current !== request) return
  snapshot = next
  listeners.forEach((fn) => fn())
}
function subscribe(listener: () => void) {
  if (!started) {
    started = true
    window.chop.onStyleAssets(() => void load())
    void load()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const useStyleAssets = () =>
  useSyncExternalStore(subscribe, () => snapshot)
export const refreshAssets = load

/* An asset and its style */

// Only a look or a style of one's own has assets. Formats, shots and effects
// follow the look of the video.
export const assetStyles = () =>
  samples.filter((s) => ["looks", "mine"].includes(kindOf(s)))
export const styleKeyOf = (ref: { id?: string; name: string }) =>
  ref.id ?? ref.name.toLowerCase()
export const styleOf = (ref: { id?: string; name: string }) =>
  samples.find((s) =>
    ref.id
      ? s.id === ref.id
      : !s.id && s.name.toLowerCase() === ref.name.toLowerCase()
  )
// A saved style can be renamed or removed after its assets were made.
export const styleTitleOf = (ref: StyleRef) => {
  const style = styleOf(ref)
  return style ? style.displayName || style.name : ref.title
}
export const fileSrc = (asset: StyleAsset, media: string) =>
  "chop://style-assets/" + asset.id + "/" + media

export function matchesAsset(asset: StyleAsset, query: string) {
  const text = [
    asset.name,
    asset.summary,
    kindName(asset.kind),
    asset.style.name,
    styleTitleOf(asset.style),
    ...asset.files.map((f) => f.name),
  ]
    .join(" ")
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((term) => text.includes(term))
}

// What stands for an asset in a message.
export const mentionOf = (asset: StyleAsset): Asset => ({
  id: crypto.randomUUID(),
  name: asset.name,
  origin: styleTitleOf(asset.style),
  scope: { kind: "asset", id: asset.id },
  reference: false,
  note: "",
})
export const agentName = (agent: PreviewAgent) =>
  agent.provider === "api" ? "your model" : names[agent.provider]
export const problemOf = (error: unknown) =>
  String(error).split("Error: ").at(-1) || "Something went wrong. Try again."
