import { label, samples, type Asset, type Message, type Style } from "./prompt"

export type Kind = "formats" | "looks" | "shots" | "effects" | "mine"
// In the order people meet them: the whole video first, then its parts.
export const kinds: {
  id: Kind
  label: string
  one: string
  about: string
}[] = [
  {
    id: "formats",
    label: "Formats",
    one: "Format",
    about: "Whole videos. Each one asks for what it needs and does the rest.",
  },
  {
    id: "looks",
    label: "Motion looks",
    one: "Look",
    about: "How a video is drawn, lit and moves, whatever it is about.",
  },
  {
    id: "shots",
    label: "Shots",
    one: "Shot",
    about: "Single scenes filled with your own words, numbers and pictures.",
  },
  {
    id: "effects",
    label: "Effects",
    one: "Effect",
    about: "Graphics that react to the person in your footage.",
  },
  {
    id: "mine",
    label: "My styles",
    one: "Style",
    about: "Styles you made or saved from your own videos.",
  },
]
export const kindOf = (s: Style): Kind =>
  s.format
    ? "formats"
    : s.effect
      ? "effects"
      : s.shot
        ? "shots"
        : s.builtin
          ? "looks"
          : "mine"
export const kindInfo = (s: Style) => kinds.find((k) => k.id === kindOf(s))!

export const styleKey = (s: Style) => s.id || s.name
// The looks arrive by name, so their groups need an order of their own.
const order = ["Graphic", "Hand-made", "Drawn", "Screen", "3D", "Cinema"]
export const groupsOf = (list: Style[]) =>
  [...new Set(list.flatMap((s) => (s.group ? [s.group] : [])))].sort(
    (a, b) => order.indexOf(a) - order.indexOf(b)
  )
// Items of one group stand together.
export function sections(list: Style[]) {
  const groups = groupsOf(list)
  return groups.length > 1
    ? groups.map((group) => ({
        group,
        items: list.filter((s) => s.group === group),
      }))
    : [{ group: "", items: list }]
}
export function matchesStyle(s: Style, query: string) {
  const text = [
    s.name,
    s.displayName,
    s.summary,
    s.group,
    s.best,
    s.needs,
    // A built-in item's long direction matches almost any word.
    ...(s.builtin
      ? [kindInfo(s).one]
      : [
          s.detail,
          s.project,
          ...(s.links || []),
          ...(s.assets?.map((a) => a.name) || []),
        ]),
  ].join(" ")
  // Each word typed has to start a word here. "PaperCut" counts as two.
  const words = (text + " " + text.replace(/([a-z])([A-Z])/g, "$1 $2"))
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .every((term) => words.some((word) => word.startsWith(term)))
}
// Styles named after the search come before those that only mention it.
export const byName = (query: string) => {
  const term = query.trim().replace(/^#/, "").toLowerCase()
  const rank = (s: Style) =>
    [s.name, s.displayName || ""].some((n) => n.toLowerCase().includes(term))
      ? 0
      : 1
  return (a: Style, b: Style) => rank(a) - rank(b)
}
// What a person has to know before they choose one.
export function styleFacts(s: Style) {
  return [
    s.best && { name: "Good for", text: s.best },
    s.needs && { name: "You give it", text: s.needs },
    s.words && { name: "Words it takes", text: s.words },
  ].filter((fact) => !!fact)
}

export function token(style: Style): Asset {
  return {
    name: style.name,
    id: crypto.randomUUID(),
    reference: false,
    note: "",
    style: true,
    styleId: style.id,
    instructions: style.detail,
  }
}
// A whole message that shows what a look can do.
export function exampleMessage(style: Style): Message {
  const asset = token(style)
  const name = label(asset)
  return {
    text: name + " " + style.example,
    assets: [asset],
    mentions: [{ id: asset.id, start: 0, end: name.length }],
  }
}
export const stylesFor = (project?: string) =>
  samples.filter((s) => !s.project || s.project === project)
