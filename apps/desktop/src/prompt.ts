import { Schema, Fragment, type Node } from "prosemirror-model"
import { EditorState, TextSelection } from "prosemirror-state"
import { EditorView, Decoration, DecorationSet } from "prosemirror-view"
import { webLinks } from "./links"
import { keymap } from "prosemirror-keymap"
import { baseKeymap } from "prosemirror-commands"
import { history, undo, redo, closeHistory } from "prosemirror-history"
import {
  ChatIcon,
  CubeIcon,
  Film01Icon,
  Folder01Icon,
} from "@hugeicons/core-free-icons"
import type { MenuItem, Progress } from "./library"
import { matchesStyle } from "./style-kinds"

export const scopeIcons = {
  video: Film01Icon,
  project: Folder01Icon,
  thread: ChatIcon,
  asset: CubeIcon,
}
const scopeLabels = {
  video: "Video",
  project: "Project",
  thread: "Thread",
  asset: "Asset",
}
const scopeHints = {
  video: "The agent can edit this video.",
  project: "Edit unarchived videos and use shared project media.",
  thread: "Share this conversation as context only.",
  asset: "Put this saved picture in the video.",
}
export type LocalFolder = { name: string; folder: string }
export type LocalInput = File | LocalFolder

export function localAsset(input: LocalInput, reference: boolean): Asset {
  return {
    id: crypto.randomUUID(),
    reference,
    note: "",
    name: input.name,
    ...("folder" in input
      ? { folder: input.folder, mime: "inode/directory" }
      : { file: input, mime: input.type || "application/octet-stream" }),
  }
}

export type Asset = {
  id: string
  name: string
  scope?: { kind: keyof typeof scopeIcons; id: string; videoId?: string }
  quote?: { text: string; role: "assistant" | "user" }
  origin?: string
  sourceVideo?: string
  range?: { start: number; end: number; revision?: string; source?: string }
  styleId?: string
  styleLinks?: string[]
  hasAudio?: boolean
  existing?: boolean
  download?: string
  instructions?: string
  folder?: string
  // A sent folder that stays where it is, and the choice to copy it instead.
  linked?: string
  copy?: boolean
  file?: File
  mime?: string
  media?: string
  src?: string
  duration?: number
  url?: string
  style?: boolean
  note: string
  reference: boolean
}
export type Message = {
  // Assets that the agent kept for later while it made this reply.
  saved?: { id: string; name: string }[]
  workers?: Progress["workers"]
  targets?: string[]
  mentions?: { id: string; start: number; end: number }[]
  opening?: { media: string; start: number; end: number; quote: string }
  brief?: string
  // Plan the video for approval, or build it from the approved storyboard.
  step?: "storyboard" | "build"
  tokens?: number
  contextSize?: number
  limits?: string
  resolvedModel?: string
  role?: "assistant" | "user"
  provider?: "codex" | "claude" | "api"
  text: string
  assets: Asset[]
}
export type Style = {
  // Part of the app rather than the user's library.
  builtin?: boolean
  // A recipe for a whole video. It says what the user has to give, and starts
  // their message. Some begin with a storyboard to approve.
  format?: boolean
  needs?: string
  start?: string
  storyboard?: boolean
  // A whole message to try a look with.
  example?: string
  // A ready-made effect for footage, not a look for the whole video.
  effect?: boolean
  // A ready-made scene for motion graphics.
  shot?: boolean
  // Where a built-in item stands in the gallery, what it suits, and what an
  // effect or a shot has to be given.
  group?: string
  best?: string
  words?: string
  // Where a copy came from, and what a style on castrapid.com has besides.
  community?: { id: string; author: string }
  shared?: {
    id: string
    version: string
    author: string
    status: "waiting" | "public" | "declined"
    note: string
    source: string
    url: string
  }
  links?: string[]
  summary?: string
  proposal?: { videoId: string; key: string }
  originVideo?: string
  cover?: string
  version?: string
  id?: string
  name: string
  removed?: string[]
  look?: Record<string, string>
  sample?: string
  displayName?: string
  project?: string
  detail: string
  assets?: Asset[]
}
export const samples: Style[] = []
// What a built-in item is, for lists that mix them.
// The format that a message names, if it is one that ships with the app.
export const formatOf = (a: Pick<Asset, "style" | "styleId" | "name">) =>
  a.style && !a.styleId
    ? samples.find((s) => s.format && s.name === a.name)
    : undefined

// The look whose example fills a message, while its words are untouched.
export const exampleOf = ({ text, assets }: Message) => {
  const first = assets.find((a) => a.style && !a.styleId)
  const look = first && samples.find((s) => s.example && s.name === first.name)
  return look && text === label(first) + " " + look.example ? look : undefined
}

export const builtinKind = (
  s: Pick<Style, "builtin" | "format" | "effect" | "shot">
) =>
  s.format
    ? "Format"
    : s.effect
      ? "Effect"
      : s.shot
        ? "Shot"
        : s.builtin
          ? "Look"
          : ""
export function isMedia(a: Asset) {
  return /^(audio|video|image)\//.test(a.mime || a.file?.type || "")
}
export function assetType(a: Asset) {
  if (a.mime === "inode/directory")
    return a.linked || (a.folder && !a.copy) ? "Linked folder" : "Folder"
  if (!isMedia(a) && (a.file || a.media)) return "File"
  return "Media"
}
export function isAttachment(a: Asset) {
  return !a.style && !a.range && !a.scope && !a.quote
}
export function scopeTitle(a: Asset) {
  return [a.scope && scopeLabels[a.scope.kind], a.name, a.origin]
    .filter(Boolean)
    .join(" · ")
}
const schema = new Schema({
  nodes: {
    doc: {
      attrs: { attachments: { default: [] } },
      content: "inline*",
      whitespace: "pre",
    },
    text: { group: "inline" },
    asset: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { item: {} },
      toDOM(node) {
        const a: Asset = node.attrs.item
        if (a.scope || a.quote)
          return [
            "span",
            {
              "data-id": a.id,
              class: "token scope-token" + (a.quote ? " quote-token" : ""),
              title: a.scope
                ? scopeTitle(a) + "\n" + scopeHints[a.scope.kind]
                : a.quote!.text,
            },
            [
              "http://www.w3.org/2000/svg svg",
              {
                viewBox: "0 0 24 24",
                width: 14,
                height: 14,
                "aria-hidden": "true",
              },
              ...(a.scope ? scopeIcons[a.scope.kind] : ChatIcon).map(
                ([tag, attrs]) => [tag, { d: attrs.d }]
              ),
            ],
            label(a),
          ]
        return [
          "span",
          {
            "data-id": a.id,
            class:
              "token " +
              (a.style
                ? "style-token"
                : a.reference
                  ? "ref-token"
                  : a.range
                    ? "time-token"
                    : ""),
            title: a.range
              ? "Replay " + a.name
              : a.style
                ? undefined
                : a.reference
                  ? [
                      a.url || a.name,
                      a.note || "Click to add a reference note",
                    ].join("\n")
                  : a.name,
          },
          label(a),
        ]
      },
      leafText: (node) => label(node.attrs.item),
    },
  },
})
export function label(item: Asset) {
  return (item.style ? "#" : item.range || item.quote ? "" : "@") + item.name
}
// Show enough of a passage to recognize it. The agent gets all of it.
function excerpt(text: string) {
  const line = text.replace(/\s+/g, " ").trim()
  const short =
    line.length > 44 ? line.slice(0, 44).replace(/\s+\S*$/, "") + "…" : line
  return "“" + short + "”"
}
function mention({ id, name, reference, note, existing }: Asset): Asset {
  return { id, name, reference, note, existing }
}
// Keep the extension last so the media importer can recognize same-named clips.
function uniqueName(name: string, names: Set<string>, file: boolean) {
  const dot = file ? name.lastIndexOf(".") : -1
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ""
  let result = name
  for (let i = 2; names.has(result); i++) result = base + " (" + i + ")" + ext
  return result
}
function attached(doc: Node): Asset[] {
  return doc.attrs.attachments
}
// Compare native file handles, never just the filename. Two takes from
// different folders can share a name, size and modification time. A pathless
// File (clipboard, restored blob) can only be identified by object identity.
function attachmentKey(a: Asset) {
  if (a.folder) return "folder:" + a.folder
  if (a.linked) return "folder:" + a.linked
  if (!a.file) return a.media ? "media:" + a.media : a.id
  const identity = window.chop.fileIdentity(a.file)
  return identity
    ? "file:" + identity + ":" + a.file.size + ":" + a.file.lastModified
    : a.file
}
function message(doc: Node): Message {
  const assets = [...attached(doc)]
  doc.forEach((n) => {
    const a = n.attrs.item
    if (a && !isAttachment(a)) assets.push(a)
  })
  return { text: doc.textContent, assets }
}
// Earlier drafts stored full attachments inline. Keep the original positions as mentions.
function restore(doc: unknown) {
  if (!doc) return
  const node = schema.nodeFromJSON(doc)
  if (node.attrs.attachments.length) return node
  const items: Asset[] = []
  const content: Node[] = []
  node.forEach((n) => {
    const a = n.attrs.item
    if (!a || a.existing || !isAttachment(a)) content.push(n)
    else {
      items.push(a)
      content.push(schema.nodes.asset.create({ item: mention(a) }))
    }
  })
  return schema.nodes.doc.create({ attachments: items }, content)
}
// Convert only complete, known handles. Escaped tags and URLs stay literal.
function resolveStyles(
  tr: import("prosemirror-state").Transaction,
  final: boolean,
  project: string
) {
  const changes: { pos: number; size: number; s: Style }[] = []
  tr.doc.forEach((n, pos) => {
    if (!n.isText) return
    for (const m of n.text!.matchAll(
      /(?:^|[\s([{"“])#([\p{L}\p{N}_-]+)(?=$|[\s.,!?;:)\]}])/gu
    )) {
      const end = pos + m.index! + m[0].length
      if (!final && end === tr.selection.from) continue
      // Quoted replies may mention a style without applying it to this cut.
      const line = n.text!.lastIndexOf("\n", end - pos - 1) + 1
      if (n.text!.startsWith("> ", line)) continue
      const s = samples.find(
        (s) =>
          (!s.project || s.project === project) &&
          s.name.toLowerCase() === m[1].toLowerCase()
      )
      if (s)
        changes.push({ pos: end - m[1].length - 1, size: m[1].length + 1, s })
    }
  })
  for (const { pos, size, s } of changes.reverse())
    tr.replaceWith(
      pos,
      pos + size,
      schema.nodes.asset.create({
        item: {
          name: s.name,
          id: crypto.randomUUID(),
          style: true,
          styleId: s.id,
          instructions: s.detail,
          reference: false,
          note: "",
        },
      })
    )
}
type Choice = Style & {
  asset?: Asset
  kind?: string
  group?: string
  hint?: string
}
function mentionChoices(doc: Node, known: Asset[]): Choice[] {
  const current = attached(doc)
  const ids = new Set(current.map((a) => a.id))
  const media = new Set(current.map((a) => a.media).filter(Boolean))
  return [
    ...current,
    ...known.filter(
      (a) => a.scope || !(ids.has(a.id) || (a.media && media.has(a.media)))
    ),
  ].map((asset, index) => {
    const copy = index >= current.length && !asset.scope && !asset.existing
    const kind = asset.scope
      ? scopeLabels[asset.scope.kind]
      : asset.existing
        ? "This video"
        : asset.reference
          ? "Reference"
          : assetType(asset)
    return {
      asset,
      name: asset.name,
      kind,
      group: asset.scope ? kind + "s" : "Media",
      detail: asset.origin || (copy ? "This project" : asset.note),
      hint: asset.scope
        ? scopeHints[asset.scope.kind]
        : !copy
          ? "Mention this attachment in your prompt."
          : asset.media
            ? "Copy this file into the current video."
            : "Attach this link as a reference.",
    }
  })
}
function queryAt(
  state: EditorState,
  known: Asset[],
  project: string,
  toolbar?: "#" | "@",
  filter = "All"
) {
  const { from, empty } = state.selection
  if (!empty && !toolbar) return null
  const before = state.doc.textBetween(0, from, "", "\uFFFC")
  const match = toolbar
    ? ["", toolbar, ""]
    : (before.match(/(#)([\p{L}\p{N}_.-]*)$/u) ??
      before.match(/(?<![\p{L}\p{N}._+-])(@)([\p{L}\p{N}_.&'’ -]*)$/u))
  if (!match) return null
  const trigger = match[1]
  const query = match[2].toLowerCase()
  const choices: Choice[] =
    trigger === "#"
      ? samples
          .filter((s) => !s.project || s.project === project)
          .sort(
            (a, b) =>
              Number(!!b.project && b.project === project) -
              Number(!!a.project && a.project === project)
          )
      : mentionChoices(state.doc, known)
  const groups = ["Videos", "Assets", "Threads", "Projects", "Media"].filter(
    (group) => choices.some((s) => s.group === group)
  )
  if (!groups.includes(filter)) filter = "All"
  const terms = query.trim().split(/ +/)
  const options = choices.filter((s) => {
    if (filter !== "All" && filter !== s.group) return false
    if (!query) return true
    // The same search as in the style picker.
    if (!s.asset) return matchesStyle(s, query)
    const search = [s.name, s.detail, s.asset.note, s.kind, s.group]
      .join(" ")
      .toLowerCase()
    return terms.every((term) => search.includes(term))
  })
  if (query) {
    // Prefer an actual title match over every clip from a matching project,
    // and over a style that only has the word in its description.
    const score = (s: Choice) =>
      Math.min(
        ...[s.name, (!s.asset && s.displayName) || s.name].map((title) => {
          const name = title.toLowerCase()
          return name === query
            ? 0
            : name.startsWith(query)
              ? 1
              : name.includes(query)
                ? 2
                : 3
        })
      )
    options.sort((a, b) => score(a) - score(b))
  }
  return {
    from: from - match[0].length,
    query,
    options,
    index: 0,
    trigger,
    groups: groups.length > 1 ? ["All", ...groups] : [],
    filter,
  }
}
export type Suggestion = NonNullable<ReturnType<typeof queryAt>>
type Events = {
  known: () => Asset[]
  project: () => string
  folderState: (state: "pending" | "failed" | "") => void
  change: (m: Message) => void
  suggest: (s: Suggestion | null) => void
  activate: (id: string) => void
  focusNote: (id: string) => void
  send: (m: Message, alternate: boolean) => Promise<boolean>
  draft: (doc: Node) => void
}
export function createPrompt(
  host: HTMLElement,
  events: Events,
  initial?: EditorState,
  restored?: unknown
) {
  let menu: Suggestion | null = null
  let dismissedAt: number | undefined
  function show(next: Suggestion | null) {
    menu = next
    events.suggest(next)
  }
  function close() {
    show(null)
  }
  function dismiss() {
    // Spaces are valid in library names. After Escape, keep treating the
    // rest of this phrase as text until a different mention begins.
    if (menu?.trigger === "@") dismissedAt = menu.from
    close()
  }
  function filter(group: string) {
    show(
      queryAt(view.state, events.known(), events.project(), undefined, group)
    )
  }
  function key(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return false
    if (menu) {
      const { index, options } = menu
      if (e.key === "Escape") {
        dismiss()
        return true
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const step = e.key === "ArrowDown" ? 1 : -1
        if (e.altKey && menu.groups.length) {
          const { groups } = menu
          filter(
            groups[
              (groups.indexOf(menu.filter) + step + groups.length) %
                groups.length
            ]
          )
          return true
        }
        if (options.length)
          show({
            ...menu,
            index: (index + step + options.length) % options.length,
          })
        return true
      }
      if (
        (e.key === "Enter" && !e.shiftKey) ||
        (e.key === "Tab" && !e.shiftKey)
      ) {
        if (options[index]) choose(index)
        else dismiss()
        return true
      }
    }
    if (e.key === "Backspace" && view.state.selection.empty) {
      const { state } = view,
        pos = state.selection.from
      const prev = state.selection.$from.nodeBefore
      const gap = prev?.isText && prev.text === " " ? 1 : 0
      if (
        pos > gap &&
        state.doc.resolve(pos - gap).nodeBefore?.type === schema.nodes.asset
      ) {
        view.dispatch(
          closeHistory(state.tr)
            .delete(pos - gap - 1, pos)
            .scrollIntoView()
        )
        events.activate("")
        return true
      }
    }
    if (e.key === "Enter") {
      if (e.shiftKey)
        view.dispatch(view.state.tr.insertText("\n").scrollIntoView())
      else submit(e.metaKey)
      return true
    }
    return false
  }
  const view: EditorView = new EditorView(host, {
    state: initial ?? fresh(restored),
    attributes: {
      class: "entry",
      role: "combobox",
      "aria-label": "Prompt",
      "aria-autocomplete": "list",
      "aria-haspopup": "listbox",
      spellcheck: "true",
    },
    decorations({ doc }) {
      const links: Decoration[] = []
      doc.forEach((node, pos) => {
        if (node.isText)
          for (const { label, start } of webLinks(node.text!))
            links.push(
              Decoration.inline(pos + start, pos + start + label.length, {
                class: "draft-url",
              })
            )
      })
      return DecorationSet.create(doc, links)
    },
    handleKeyDown: (_, e) => key(e),
    handlePaste: (_, e) => {
      const data = e.clipboardData
      if (!data) return false
      if (data.files.length) files(data.files, false, data.items)
      else {
        const text = data.getData("text/plain")
        if (text) view.dispatch(view.state.tr.insertText(text).scrollIntoView())
      }
      return true
    },
    handleDOMEvents: {
      blur: () => {
        close()
        return false
      },
      click: (_, e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>("[data-id]")
          ?.dataset.id
        if (id) events.activate(id)
        return false
      },
      drop: (_, e) => {
        e.preventDefault()
        return true
      },
    },
    dispatchTransaction(tr) {
      if (
        tr.docChanged &&
        tr.getMeta("uiEvent") !== "undo" &&
        !view.composing &&
        !tr.getMeta("history$")
      )
        resolveStyles(tr, false, events.project())
      const state = view.state.apply(tr)
      view.updateState(state)
      if (tr.docChanged) {
        events.change(message(state.doc))
        events.draft(state.doc)
      }
      if ((tr.docChanged || tr.selectionSet) && view.hasFocus()) {
        const next = queryAt(
          state,
          events.known(),
          events.project(),
          undefined,
          menu?.filter
        )
        if (next?.trigger === "@" && next.from === dismissedAt) return
        dismissedAt = undefined
        show(next)
      }
    },
  })
  function fresh(doc?: unknown) {
    return EditorState.create({
      schema,
      doc: restore(doc),
      plugins: [
        history(),
        keymap({ "Mod-z": undo, "Shift-Mod-z": redo, "Mod-y": redo }),
        keymap(baseKeymap),
      ],
    })
  }
  function insert(items: Asset[], from = view.state.selection.from) {
    if (!items.length) return
    const { state } = view
    const to = state.selection.to
    const trailing = state.doc.textBetween(
      to,
      Math.min(to + 1, state.doc.content.size)
    )
    const nodes = items.flatMap((item, i) => {
      const token = schema.nodes.asset.create({ item })
      return i === items.length - 1 && /^[\s.,!?]/.test(trailing)
        ? [token]
        : [token, schema.text(" ")]
    })
    if (
      from > 0 &&
      !/[\s([{]/.test(state.doc.textBetween(from - 1, from, "", "\uFFFC"))
    )
      nodes.unshift(schema.text(" "))
    const fragment = Fragment.fromArray(nodes)
    const tr = closeHistory(state.tr).replaceWith(from, to, fragment)
    const end = from + fragment.size + (trailing === " " ? 1 : 0)
    view.dispatch(
      tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView()
    )
    view.focus()
    begin(items[0])
    events.activate(items.at(-1)!.id)
  }
  // A format in an empty message starts the sentence that it needs.
  function begin(item: Asset) {
    const start = formatOf(item)?.start
    const { doc, tr } = view.state
    if (start && message(doc).text.trim() === label(item))
      view.dispatch(tr.insertText(start).scrollIntoView())
  }
  // A message has one format. Choosing it again takes it out.
  function format(item: Asset) {
    close()
    const { doc } = view.state
    const tr = closeHistory(view.state.tr)
    let chosen = false
    const old: { from: number; to: number }[] = []
    doc.forEach((node, from) => {
      const own = node.attrs.item && formatOf(node.attrs.item)
      if (!own) return
      chosen ||= own.name === item.name
      let to = from + node.nodeSize
      const rest = doc.textBetween(to, doc.content.size, "", "\uFFFC")
      if (rest.startsWith(" ")) to++
      // Words the user has not touched go with the format they came from.
      if (own.start && rest.trim() === own.start.trim()) to = doc.content.size
      old.push({ from, to })
    })
    for (const { from, to } of old.reverse()) tr.delete(from, to)
    if (!chosen) {
      const start = tr.doc.content.size ? "" : (formatOf(item)?.start ?? "")
      tr.insert(0, [
        schema.nodes.asset.create({ item }),
        schema.text(" " + start),
      ])
    }
    tr.setSelection(TextSelection.atEnd(tr.doc))
    // Focus first. Otherwise the editor takes its old place in the text back.
    view.focus()
    view.dispatch(tr.scrollIntoView())
    if (!chosen) events.activate(item.id)
  }
  // Fill an empty message with a look and something to make with it.
  function example(item: Asset) {
    close()
    const { doc } = view.state
    const text = samples.find((s) => s.name === item.name)?.example
    if (!text || (doc.textContent.trim() && !exampleOf(message(doc)))) return
    const tr = closeHistory(view.state.tr).replaceWith(0, doc.content.size, [
      schema.nodes.asset.create({ item }),
      schema.text(" " + text),
    ])
    tr.setSelection(TextSelection.atEnd(tr.doc))
    view.focus()
    view.dispatch(tr.scrollIntoView())
    events.activate(item.id)
  }
  function choose(index: number, source = menu) {
    const option = source?.options[index]
    if (!source || !option) return
    close()
    if (option.asset) {
      const a = option.asset,
        from = source.from
      if (a.scope) return insert([{ ...a, id: crypto.randomUUID() }], from)
      if (!a.existing && !attached(view.state.doc).includes(a)) {
        const item = { ...a, id: crypto.randomUUID() }
        const added = attach([item])
        if (added) insert([mention(added)], from)
        return
      }
      return insert([mention(a)], from)
    }
    insert(
      [
        {
          id: crypto.randomUUID(),
          name: option.name,
          style: true,
          styleId: option.id,
          instructions: option.detail,
          reference: false,
          note: "",
        },
      ],
      source.from
    )
  }
  // Put a style from the picker where the user was typing.
  function pick(style: Style) {
    close()
    const { state } = view
    const typed = queryAt(state, events.known(), events.project())
    const from = typed?.trigger === "#" ? typed.from : state.selection.from
    const item: Asset = {
      id: crypto.randomUUID(),
      name: style.name,
      style: true,
      styleId: style.id,
      instructions: style.detail,
      reference: false,
      note: "",
    }
    if (style.format && from === state.selection.from) {
      // A message has one format, so a new one takes the place of the old.
      if (!message(state.doc).assets.some((a) => formatOf(a) === style))
        format(item)
      return view.focus()
    }
    insert([item], from)
  }
  // The same for an asset, where an @ was typed.
  function pickAsset(item: Asset) {
    const typed = queryAt(view.state, events.known(), events.project())
    close()
    insert([item], typed?.trigger === "@" ? typed.from : undefined)
  }
  // What has been typed after #, to go on searching for it in the picker.
  function typedStyle() {
    const typed = queryAt(view.state, events.known(), events.project())
    close()
    return typed?.trigger === "#" ? typed.query : ""
  }
  // A click opens an OS menu. Typing keeps focus and filtering in the editor.
  async function browse(trigger: "@") {
    close()
    const state = view.state
    const existing = queryAt(state, events.known(), events.project())
    const source =
      existing?.trigger === trigger
        ? existing
        : queryAt(state, events.known(), events.project(), trigger)!
    let items: MenuItem[] = source.options.map((s, i) => {
      const detail = [s.kind, s.detail]
        .filter(Boolean)
        .join(" · ")
        .replace(/\s+/g, " ")
        .trim()
      return {
        id: "pick:" + i,
        label: s.displayName || s.name,
        sublabel: detail.length > 56 ? detail.slice(0, 55) + "…" : detail,
        toolTip: [detail, s.hint].filter(Boolean).join("\n").slice(0, 512),
      }
    })
    if (!source.query && source.groups.length) {
      // Leave attached files one click away even in a large library.
      const current = attached(state.doc).length
      const local = items.slice(0, current)
      const library = source.groups.slice(1).flatMap((label) => {
        const children = items.filter(
          (_, i) => i >= current && source.options[i].group === label
        )
        return children.length ? [{ label, children }] : []
      })
      items = [
        ...local,
        ...(local.length && library.length ? [{ label: "-" }] : []),
        ...library,
      ]
    }
    const action = await window.chop.menu([
      ...(items.length
        ? items
        : [
            {
              label: "No matching items",
              enabled: false,
            },
          ]),
    ])
    if (
      view.isDestroyed ||
      state.doc !== view.state.doc ||
      !state.selection.eq(view.state.selection)
    )
      return
    view.focus()
    if (action?.startsWith("pick:")) choose(Number(action.slice(5)), source)
  }
  async function files(
    list?: FileList,
    reference = false,
    items?: DataTransferItemList
  ) {
    const inputs: LocalInput[] = Array.from(list ?? [])
    // Chromium can restore regular files from IndexedDB, but a directory
    // File loses its native path on reload. Use the same grant as the picker.
    const indices = Array.from(items ?? [])
      .filter((item) => item.kind === "file")
      .flatMap((item, i) => (item.webkitGetAsEntry()?.isDirectory ? [i] : []))
    if (!list || indices.length) {
      events.folderState("pending")
      try {
        const folders = await window.chop.folders(
          list ? indices.map((i) => list[i]) : undefined
        )
        if (view.isDestroyed) return
        folders.forEach((folder, i) => {
          inputs[indices[i] ?? i] = folder
        })
        events.folderState("")
      } catch {
        events.folderState("failed")
        return
      }
    }
    attach(inputs.map((input) => localAsset(input, reference)))
  }
  function link(text: string, reference = true) {
    if (!/^https?:\/\/\S+$/i.test(text.trim()) || !URL.canParse(text))
      return false
    const url = new URL(text)
    return attach([
      {
        id: crypto.randomUUID(),
        name: url.hostname.replace(/^www\./, ""),
        url: url.href,
        reference,
        note: "",
      },
    ])
  }
  function attach(items: Asset[]) {
    if (!items.length) return
    const previous = attached(view.state.doc)
    const names = new Set(previous.map((a) => a.name))
    const media = new Map<string | File, Asset>()
    const references = new Map<string | File, Asset>()
    const group = (a: Asset) => (a.reference ? references : media)
    for (const a of previous) group(a).set(attachmentKey(a), a)
    const added: Asset[] = []
    let existing: Asset | undefined
    for (const a of items) {
      const key = attachmentKey(a)
      const duplicate = group(a).get(key)
      if (duplicate) {
        existing ??= duplicate
        continue
      }
      const name = uniqueName(a.name, names, !a.url || !!a.mime)
      const item = { ...a, name }
      names.add(name)
      added.push(item)
      group(a).set(key, item)
    }
    if (added.length)
      view.dispatch(
        closeHistory(view.state.tr).setDocAttribute("attachments", [
          ...previous,
          ...added,
        ])
      )
    const first = added[0] ?? existing
    close()
    view.focus()
    events.activate(first.id)
    if (first.reference) events.focusNote(first.id)
    return first
  }
  function change(ids: Set<string>, patch?: Partial<Asset>) {
    const { state } = view
    const items = attached(state.doc)
    if (!items.some((a) => ids.has(a.id))) return
    const next = items.flatMap((a) =>
      !ids.has(a.id) ? [a] : patch ? [{ ...a, ...patch }] : []
    )
    const tr = state.tr.setDocAttribute("attachments", next)
    state.doc.forEach((n, pos) => {
      const a = n.attrs.item
      if (!a || !ids.has(a.id)) return
      if (patch)
        tr.setNodeMarkup(pos, undefined, { item: mention({ ...a, ...patch }) })
      else {
        const after = state.doc.textBetween(
          pos + 1,
          Math.min(pos + 2, state.doc.content.size)
        )
        const start = tr.mapping.map(pos)
        tr.delete(start, start + (after === " " ? 2 : 1))
      }
    })
    if (patch?.note !== undefined && Object.keys(patch).length === 1)
      tr.setMeta("addToHistory", false)
    else closeHistory(tr)
    view.dispatch(tr)
    if (!patch) view.focus()
  }
  function edit(id: string, patch?: Partial<Asset>) {
    if (patch?.name) {
      const names = new Set(
        attached(view.state.doc)
          .filter((a) => a.id !== id)
          .map((a) => a.name)
      )
      patch = { ...patch, name: uniqueName(patch.name, names, true) }
    }
    change(new Set([id]), patch)
  }
  function clearGroup(reference: boolean) {
    change(
      new Set(
        attached(view.state.doc)
          .filter((a) => a.reference === reference)
          .map((a) => a.id)
      )
    )
  }
  let busy = false
  // Command-Return sends the other way during a response.
  async function submit(alternate = false) {
    const tr = view.state.tr
    resolveStyles(tr, true, events.project())
    if (tr.docChanged) view.dispatch(tr)
    const m = message(view.state.doc)
    if (busy || (!m.text.trim() && !m.assets.length)) return
    // The stored text is trimmed. Atom positions in ProseMirror count one
    // character, while their expanded names in the transcript can span many.
    const mentions: NonNullable<Message["mentions"]> = []
    let offset = m.text.trimStart().length - m.text.length
    view.state.doc.forEach((node) => {
      const end = offset + node.textContent.length
      if (node.attrs.item)
        mentions.push({ id: node.attrs.item.id, start: offset, end })
      offset = end
    })
    m.mentions = mentions
    if (!m.text.trim()) m.text = m.assets.map((a) => a.name).join(", ")
    busy = true
    const original = view.state.doc
    const focused = view.hasFocus()
    view.setProps({ editable: () => false })
    const saved = await events.send({ ...m, text: m.text.trim() }, alternate)
    busy = false
    if (view.isDestroyed) return
    view.setProps({ editable: () => true })
    if (focused && document.activeElement === document.body) view.focus()
    if (!saved || view.state.doc !== original) return
    view.updateState(fresh())
    dismissedAt = undefined
    events.draft(view.state.doc)
    close()
    events.change(message(view.state.doc))
    events.activate("")
  }
  events.change(message(view.state.doc))
  return {
    view,
    hover: (index: number) => {
      if (menu) show({ ...menu, index })
    },
    browse,
    pick,
    pickAsset,
    typedStyle,
    filter,
    choose,
    insert,
    format,
    example,
    // Put a sent message back in front of the current draft.
    load(m: Message) {
      if (busy) return
      const files = m.assets.filter(isAttachment)
      const nodes: Node[] = []
      let at = 0
      const write = (text: string) => text && nodes.push(schema.text(text))
      if (m.text !== files.map((a) => a.name).join(", ")) {
        for (const { id, start, end } of m.mentions ?? []) {
          const item = m.assets.find((a) => a.id === id)
          if (!item || start < at || m.text.slice(start, end) !== label(item))
            continue
          write(m.text.slice(at, start))
          nodes.push(
            schema.nodes.asset.create({
              item: isAttachment(item) ? mention(item) : item,
            })
          )
          at = end
        }
        write(m.text.slice(at))
      }
      const { doc, tr } = view.state
      if (nodes.length && doc.content.size) write("\n\n")
      const fragment = Fragment.fromArray(nodes)
      const current = attached(doc)
      tr.insert(0, fragment).setDocAttribute("attachments", [
        ...files.filter((a) => !current.some((b) => b.id === a.id)),
        ...current,
      ])
      view.dispatch(
        closeHistory(tr)
          .setSelection(TextSelection.create(tr.doc, fragment.size))
          .scrollIntoView()
      )
      view.focus()
    },
    quote(quote: NonNullable<Asset["quote"]>) {
      if (busy) return
      insert([
        {
          id: crypto.randomUUID(),
          name: excerpt(quote.text),
          note: "",
          reference: false,
          quote,
        },
      ])
    },
    attach,
    clearGroup,
    files,
    link,
    edit,
    submit,
    close,
  }
}
