import { modelName } from "./modelChoices"

export type Tokens = {
  input: number
  cached: number
  write: number
  write1h: number
  output: number
  tokens: number
  usd: number
  // Of those, tokens of models on this Mac, and of models without a price.
  local: number
  unpriced: number
}
export type UsageRange = {
  days: number
  total: Tokens
  previous?: Tokens
  series: {
    at: number
    usd: number
    tokens: number
    // Claude, Codex and connections, in this order.
    split: { usd: number; tokens: number }[]
  }[]
  models: (Tokens & {
    id: string
    name: string
    model: string
    provider: string
    connection?: string
    onMac: boolean
    priced: boolean
  })[]
  kinds: (Tokens & { id: string })[]
  videos: (Tokens & { id: string; title: string; exists: boolean })[]
}
export type UsageReport = {
  now: number
  checked: string
  started?: number
  first: number | null
  earlier: boolean
  ranges: UsageRange[]
}

export type Space = { size: number; frees: number; files: number }
export type StorageItem = Space & {
  id: string
  section: "work" | "models" | "temporary" | "app"
  name: string
  safety: "safe" | "again" | "yours" | "keep"
  about: string
  path: string
  // The word on its button, for things that can be cleared here.
  clear?: string
  // Where else it is managed.
  open?: "settings" | "styles" | "assets"
  items?: (Space & {
    id: string
    name: string
    project?: string
    time?: number
    media?: number
    versions?: number
    kind?: string
  })[]
}
export type StorageOverview = {
  at: number
  size: number
  safe: number
  disk?: { free: number; total: number }
  items: StorageItem[]
}

export type Finding = {
  key: string
  level: "broken" | "fix" | "unneeded"
  about: { type: string; id?: string; name: string }
  title: string
  detail: string
  action?: {
    type: string
    id?: string
    changes?: { old: string; new: string }[]
  }
  helper?: boolean
  folder?: boolean
}
export type HelperState = {
  messages: {
    role: "user" | "assistant"
    text: string
    found?: number
    time: number
  }[]
  findings: Finding[]
  hidden: number
  done: {
    id: string
    about: Finding["about"]
    title: string
    type: string
    time: number
    undo: boolean
  }[]
  replies: string[]
  looked?: Record<string, number>
  checked?: number
  looking: boolean
  running: boolean
  activity: string
  text: string
  problem?: string
}

export const money = (usd: number) =>
  usd > 0 && usd < 0.01
    ? "< $0.01"
    : usd.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: usd >= 1000 ? 0 : 2,
        minimumFractionDigits: usd >= 1000 ? 0 : 2,
      })
export const count = (n: number) =>
  n < 10000
    ? n.toLocaleString("en-US")
    : n.toLocaleString("en-US", {
        notation: "compact",
        maximumFractionDigits: n >= 1e6 ? 1 : 0,
      })
export function bytes(n: number) {
  if (n >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + " GB"
  if (n >= 1e6) return Math.round(n / 1e6) + " MB"
  return n ? Math.max(1, Math.round(n / 1e3)) + " KB" : "0 KB"
}
// Saved with dashes only, so gpt-6-3-astra has to become GPT-6.3 Astra.
export const nameOf = (model: string) =>
  modelName(model.replace(/^(gpt-\d+)-(\d+)(?=-|$)/, "$1.$2"))

export const reason = (error: unknown) =>
  String((error as Error)?.message ?? error).replace(
    /^Error invoking remote method '[^']+': (?:\w*Error: )?/,
    ""
  )
