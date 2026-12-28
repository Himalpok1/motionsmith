import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import Markdown from "react-markdown"
import {
  ArrowRight01Icon,
  Attachment01Icon,
  ArrowUp02Icon,
  Cancel01Icon,
  File01Icon,
  Folder01Icon,
  FolderAddIcon,
  GithubIcon,
  Globe02Icon,
  Image01Icon,
  PencilEdit01Icon,
  PaintbrushIcon,
  ReloadIcon,
  StopIcon,
  YoutubeIcon,
} from "@hugeicons/core-free-icons"
import { Buddy } from "./Buddy"
import { Icon } from "./Icon"
import { webAddress, webLinks } from "./links"
import { samples, type LocalInput, type Style } from "./prompt"
import { styleHandle, styleTitle } from "../style-name.mjs"
import { WebLink } from "./WebLink"
import { WorkspacePage } from "./WorkspacePage"
import type { PreviewAgent, Provider } from "./library"
import "./style-chat.css"

export type Reference = {
  id: string
  kind: "link" | "file" | "folder"
  name: string
  url?: string
  source: "github" | "video" | "page" | "file"
  mime?: string
  status: "waiting" | "reading" | "ready" | "failed"
  problem?: string
  picture?: string
}
export type Draft = {
  name: string
  summary: string
  detail: string
  colors: string[]
  pictures: string[]
  // A path, "drawn", "none", or "keep" for the one a saved style has.
  cover: string
  project?: boolean
  version: string
}
export type DraftChange = Partial<
  Pick<Draft, "name" | "summary" | "detail" | "cover" | "project">
>
export type Chat = {
  id: string
  messages: {
    role: "user" | "assistant"
    text: string
    references?: string[]
    provider?: Provider
    changed?: boolean
    time: number
  }[]
  references: Reference[]
  pictures: { path: string; from: string }[]
  draft?: Draft
  // A saved style that is close to the draft.
  similar?: { id: string; name: string; why: string }
  // The saved style that the draft will replace, once it is written.
  target?: { id: string; name: string; detail: string; ready: boolean }
  drawn?: string
  replies: string[]
  running: boolean
  activity: string
  text: string
  problem?: string
  drawing: boolean
  drawProblem?: string
}

const pictureOf = (path: string) =>
  "chop://style-chat/" + path.split("/").map(encodeURIComponent).join("/")
const reason = (error: unknown) => String(error).split("Error: ").at(-1)!

const parts = {
  a: ({ href, children }: { href?: string; children?: ReactNode }) => (
    <WebLink href={href || ""}>{children}</WebLink>
  ),
}

const starters = [
  "Paper cut-outs in warm colours that pop up like a children’s book",
  "Dark, precise tech look with thin glowing lines and slow camera moves",
  "Loud street posters: huge type, torn edges and hard cuts on the beat",
]

function linkIcon(url: string) {
  const host = webAddress(url)?.hostname ?? ""
  return /(^|\.)github\.com$/.test(host)
    ? GithubIcon
    : /(^|\.)(youtube\.com|youtu\.be)$/.test(host)
      ? YoutubeIcon
      : Globe02Icon
}
function referenceIcon(r: Reference) {
  if (r.url) return linkIcon(r.url)
  if (r.kind === "folder") return Folder01Icon
  return r.mime?.startsWith("image/") ? Image01Icon : File01Icon
}
// People leave out the https:// when they type an address.
function typedLink(value: string) {
  const text = value.trim()
  if (!text || /\s/.test(text)) return
  const url = webAddress(/^[a-z]+:\/\//i.test(text) ? text : "https://" + text)
  return url && url.hostname.includes(".") ? url.href : undefined
}

// What is typed but not sent yet. It outlives the page. Files can't be kept
// after a restart, so they only live as long as the window.
type Unsent = { text: string; github: string; other: string; links: string[] }
const slot = "styleChatDraft"
const nothing: Unsent = { text: "", github: "", other: "", links: [] }
function readUnsent(): Unsent {
  try {
    return { ...nothing, ...JSON.parse(localStorage.getItem(slot) || "{}") }
  } catch {
    return nothing
  }
}
type Attached = { id: string; input: LocalInput }
let attachedFiles: Attached[] = []

function ReferenceChip({ reference: r }: { reference: Reference }) {
  return (
    <span
      className="chat-reference"
      data-status={r.status}
      title={r.problem || r.url || r.name}
    >
      <Icon icon={referenceIcon(r)} size={15} />
      <span>{r.name}</span>
      {r.status === "reading" && <small>Reading…</small>}
      {r.status === "failed" && <small>Couldn’t open</small>}
    </span>
  )
}

function Composer({
  busy,
  first,
  picker,
  links: offered = [],
  send,
  stop,
}: {
  busy: boolean
  first: boolean
  picker?: ReactNode
  links?: string[]
  send: (text: string, links: string[], files: Attached[]) => Promise<boolean>
  stop: () => void
}) {
  const [unsent, setUnsent] = useState<Unsent>(() => {
    const saved = readUnsent()
    return { ...saved, links: [...new Set([...saved.links, ...offered])] }
  })
  const [files, setFiles] = useState(attachedFiles)
  const [problem, warn] = useState("")
  const [over, setOver] = useState(false)
  const [sending, setSending] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const chooser = useRef<HTMLInputElement>(null)
  useEffect(() => {
    localStorage.setItem(slot, JSON.stringify(unsent))
  }, [unsent])
  useEffect(() => {
    attachedFiles = files
  }, [files])
  const change = (next: Partial<Unsent>) =>
    setUnsent((old) => ({ ...old, ...next }))
  const add = (inputs: LocalInput[]) =>
    setFiles((old) => [
      ...old,
      ...inputs.map((input) => ({ id: crypto.randomUUID(), input })),
    ])

  // A link typed in one of the two fields becomes a chip, so more can follow.
  function include(key: "github" | "other") {
    if (!unsent[key].trim()) return true
    const link = typedLink(unsent[key])
    if (!link) {
      warn("That doesn’t look like a link. Check it and try again.")
      return false
    }
    if (key === "github" && linkIcon(link) !== GithubIcon) {
      warn("That isn’t a GitHub link. Put it in the field next to it.")
      return false
    }
    warn("")
    setUnsent((old) => ({
      ...old,
      [key]: "",
      links: [...new Set([...old.links, link])],
    }))
    return true
  }
  async function submit() {
    if (busy || sending) return
    if (!include("github") || !include("other")) return
    const links = [
      ...new Set(
        [
          ...unsent.links,
          typedLink(unsent.github),
          typedLink(unsent.other),
          ...[...webLinks(unsent.text)].map((l) => l.url.href),
        ].filter((l) => l !== undefined)
      ),
    ]
    if (!unsent.text.trim() && !links.length && !files.length) {
      warn("Describe the style, or add a link or a file.")
      field.current?.focus()
      return
    }
    setSending(true)
    try {
      if (await send(unsent.text.trim(), links, files)) {
        setUnsent(nothing)
        setFiles([])
        warn("")
      }
    } catch (error) {
      warn(reason(error))
    } finally {
      setSending(false)
      field.current?.focus()
    }
  }
  const slots = [
    {
      key: "github" as const,
      label: "GitHub link",
      placeholder: "GitHub link",
      icon: GithubIcon,
    },
    {
      key: "other" as const,
      label: "Video or web link",
      placeholder: "YouTube or any other link",
      icon: YoutubeIcon,
    },
  ]
  return (
    <form
      className="chat-composer"
      data-over={over}
      aria-label="Message"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOver(false)
      }}
      onDrop={async (e) => {
        e.preventDefault()
        e.stopPropagation()
        setOver(false)
        const items = [...e.dataTransfer.items]
        const dropped = [...e.dataTransfer.files]
        if (dropped.length) {
          // A dropped folder arrives as a File that can't be read.
          const isFolder = items
            .filter((i) => i.kind === "file")
            .map((i) => i.webkitGetAsEntry()?.isDirectory)
          const folders = dropped.filter((_, i) => isFolder[i])
          add(dropped.filter((_, i) => !isFolder[i]))
          if (folders.length)
            await window.chop
              .folders(folders)
              .then(add, () => warn("Couldn’t attach the folder."))
          return
        }
        const link = typedLink(
          (
            e.dataTransfer.getData("text/uri-list") ||
            e.dataTransfer.getData("text/plain")
          ).split("\n")[0]
        )
        if (link)
          setUnsent((old) => ({
            ...old,
            links: [...new Set([...old.links, link])],
          }))
      }}
    >
      {(!!unsent.links.length || !!files.length) && (
        <div className="chat-added">
          {unsent.links.map((link) => (
            <span className="chat-reference" key={link} title={link}>
              <Icon icon={linkIcon(link)} size={15} />
              <span>
                {link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
              </span>
              <button
                type="button"
                aria-label={"Remove " + link}
                onClick={() =>
                  change({ links: unsent.links.filter((l) => l !== link) })
                }
              >
                <Icon icon={Cancel01Icon} size={13} />
              </button>
            </span>
          ))}
          {files.map(({ id, input }) => (
            <span className="chat-reference" key={id} title={input.name}>
              <Icon
                icon={
                  "folder" in input
                    ? Folder01Icon
                    : input.type.startsWith("image/")
                      ? Image01Icon
                      : File01Icon
                }
                size={15}
              />
              <span>{input.name}</span>
              <button
                type="button"
                aria-label={"Remove " + input.name}
                onClick={() => setFiles(files.filter((f) => f.id !== id))}
              >
                <Icon icon={Cancel01Icon} size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={field}
        autoFocus
        rows={first ? 3 : 1}
        aria-label="Describe the style"
        placeholder={
          first
            ? "Describe the look, the mood and how things should move…"
            : "What should change?"
        }
        value={unsent.text}
        onChange={(e) => change({ text: e.target.value })}
        onPaste={(e) => {
          const pasted = [...e.clipboardData.files]
          if (!pasted.length) return
          e.preventDefault()
          add(pasted)
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing)
            return
          e.preventDefault()
          void submit()
        }}
      />
      <div className="chat-links">
        {slots.map(({ key, label, placeholder, icon }) => (
          <label key={key} title={label}>
            <Icon icon={icon} size={17} />
            <input
              aria-label={label}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder={placeholder}
              value={unsent[key]}
              onChange={(e) => change({ [key]: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return
                e.preventDefault()
                if (unsent[key].trim()) include(key)
                else void submit()
              }}
            />
            {unsent[key].trim() && (
              <button type="button" onClick={() => include(key)}>
                Add
              </button>
            )}
          </label>
        ))}
      </div>
      {problem && <small role="alert">{problem}</small>}
      <div className="chat-tools">
        <button
          type="button"
          aria-label="Add files"
          title="Add pictures, videos or documents"
          onClick={() => chooser.current?.click()}
        >
          <Icon icon={Attachment01Icon} size={16} />
          <span>Add files</span>
        </button>
        <button
          type="button"
          aria-label="Add folder"
          title="Add a folder"
          onClick={async () => {
            try {
              add(await window.chop.folders())
            } catch {
              warn(
                "Couldn’t attach the folder. Check folder access and try again."
              )
            }
          }}
        >
          <Icon icon={FolderAddIcon} size={16} />
          <span>Add folder</span>
        </button>
        <input
          ref={chooser}
          type="file"
          hidden
          multiple
          onChange={(e) => {
            add([...(e.target.files || [])])
            e.target.value = ""
          }}
        />
        <div className="chat-agent">{picker}</div>
        {busy ? (
          <button
            type="button"
            className="send"
            aria-label="Stop"
            title="Stop"
            onClick={stop}
          >
            <Icon icon={StopIcon} size={17} strokeWidth={2.2} />
          </button>
        ) : (
          <button
            type="submit"
            className="send"
            aria-label="Send"
            title="Send (Return)"
            disabled={sending}
          >
            <Icon icon={ArrowUp02Icon} size={20} strokeWidth={2.2} />
          </button>
        )}
      </div>
    </form>
  )
}

// Decode the drawing as an isolated picture. Its markup never enters the page.
async function rasterize(path: string) {
  const image = new Image()
  image.crossOrigin = "anonymous"
  image.src = pictureOf(path)
  await image.decode()
  const canvas = document.createElement("canvas")
  canvas.width = 640
  canvas.height = 360
  canvas.getContext("2d")!.drawImage(image, 0, 0, 640, 360)
  return canvas.toDataURL("image/png")
}

// Which lines an update takes out and puts in. Longest common lines, so a part
// that only moved down is not shown as new.
export function changedLines(before: string, after: string) {
  const split = (text: string) =>
    text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
  const a = split(before)
  const b = split(after)
  const same = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  )
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      same[i][j] =
        a[i] === b[j]
          ? same[i + 1][j + 1] + 1
          : Math.max(same[i + 1][j], same[i][j + 1])
  const lines: { kind: "out" | "in"; text: string }[] = []
  let kept = 0
  for (let i = 0, j = 0; i < a.length || j < b.length;)
    if (i < a.length && j < b.length && a[i] === b[j]) {
      kept++
      i++
      j++
    } else if (
      j >= b.length ||
      (i < a.length && same[i + 1][j] >= same[i][j + 1])
    )
      lines.push({ kind: "out", text: a[i++] })
    else lines.push({ kind: "in", text: b[j++] })
  return { lines, kept }
}
function Changes({ before, after }: { before: string; after: string }) {
  const { lines, kept } = changedLines(before, after)
  return (
    <details className="old-style draft-changes">
      <summary>
        <Icon icon={ArrowRight01Icon} size={14} />
        {lines.length ? "What changes" : "The instructions stay the same"}
        <small>
          {kept} {kept === 1 ? "line stays" : "lines stay"}
        </small>
      </summary>
      <ul>
        {lines.map((l, i) => (
          <li key={i} data-kind={l.kind}>
            <b>{l.kind === "in" ? "New" : "Removed"}</b>
            {l.text}
          </li>
        ))}
      </ul>
    </details>
  )
}

function DraftCard({
  chat,
  draft,
  agent,
  project,
  canUse,
  onSaved,
}: {
  chat: Chat
  draft: Draft
  agent: PreviewAgent
  project?: string
  canUse: boolean
  onSaved: (style: Style, use: boolean) => void
}) {
  const [name, setName] = useState(draft.name)
  const [problem, warn] = useState("")
  const [saving, setSaving] = useState(false)
  const { target } = chat
  // An update that isn't written yet must not replace anything.
  const locked = chat.running || saving || (!!target && !target.ready)
  const old = target && samples.find((s) => s.id === target.id)
  const oldCover =
    old?.cover && old.cover !== "none"
      ? `chop://styles/${old.id}/${old.cover}`
      : undefined
  const cover =
    draft.cover === "keep"
      ? oldCover
      : draft.cover === "drawn"
        ? chat.drawn && pictureOf(chat.drawn)
        : draft.cover !== "none"
          ? pictureOf(draft.cover)
          : undefined
  const hasCover = !!cover
  // The pictures the agent picked come first. The rest are one click away.
  const others = chat.pictures.filter((p) => !draft.pictures.includes(p.path))
  const choices = [
    ...(target && oldCover
      ? [{ id: "keep", src: oldCover, label: "The one it has" }]
      : []),
    ...(chat.drawn
      ? [{ id: "drawn", src: pictureOf(chat.drawn), label: "Drawn" }]
      : []),
    ...[...draft.pictures.map((path) => ({ path, from: "" })), ...others]
      .slice(0, 12)
      .map(({ path, from }) => ({
        id: path,
        src: pictureOf(path),
        label: from ? "From " + from : "Reference picture",
      })),
  ]
  const edit = (change: DraftChange) =>
    void window.chop.styleChat("edit", change)
  async function save(use: boolean) {
    const title = styleTitle(name)
    const handle = styleHandle(title)
    if (!handle) return warn("Include a letter or number in the style name.")
    if (
      !target &&
      samples.some((s) => s.name.toLowerCase() === handle.toLowerCase())
    )
      return warn("You already have a style with this name. Choose another.")
    setSaving(true)
    warn("")
    try {
      const picture =
        draft.cover === "drawn" && chat.drawn
          ? await rasterize(chat.drawn).catch(() => undefined)
          : undefined
      const style = await window.chop.saveStyleChat({
        project: draft.project ? project : undefined,
        picture,
      })
      const index = samples.findIndex((s) => s.id === style.id)
      if (index < 0) samples.push(style)
      else samples.splice(index, 1, style)
      onSaved(style, use)
    } catch (error) {
      warn(reason(error))
      setSaving(false)
    }
  }
  return (
    <>
      {target && (
        <div className="draft-target">
          <span>
            {target.ready
              ? "Saving updates "
              : chat.running
                ? "Working on the update of "
                : "Not updated yet: "}
            <b>{target.name}</b>
          </span>
          <button
            type="button"
            disabled={chat.running || saving}
            onClick={() =>
              void window.chop
                .styleChat("separate")
                .catch((error) => warn(reason(error)))
            }
          >
            Keep as a new style
          </button>
        </div>
      )}
      <div className="draft-scroll">
        <div className="draft-cover" data-empty={!hasCover}>
          {hasCover ? (
            <img key={cover} alt="Preview of the style" src={cover} />
          ) : (
            <Icon icon={PaintbrushIcon} size={26} />
          )}
          <button
            type="button"
            className="draft-draw"
            disabled={chat.drawing || locked}
            onClick={() => void window.chop.styleChat("draw", agent)}
          >
            <Icon icon={chat.drawn ? ReloadIcon : PaintbrushIcon} size={14} />
            {chat.drawing
              ? "Drawing…"
              : chat.drawn
                ? "Draw again"
                : "Draw a preview"}
          </button>
        </div>
        {chat.drawProblem && (
          <small role="alert">
            The preview couldn’t be drawn. {chat.drawProblem}
          </small>
        )}
        {choices.length > 1 && (
          <div className="draft-pictures" role="group" aria-label="Preview">
            {choices.map((c) => (
              <button
                type="button"
                key={c.id}
                disabled={locked}
                aria-label={"Use as preview: " + c.label}
                title={c.label}
                aria-pressed={draft.cover === c.id}
                onClick={() => edit({ cover: c.id })}
              >
                <img alt="" loading="lazy" src={c.src} />
              </button>
            ))}
          </div>
        )}
        <label>
          <span>
            Name{" "}
            <small aria-hidden>
              {target ? "" : "#" + styleHandle(styleTitle(name))}
            </small>
          </span>
          <input
            aria-label="Style name"
            maxLength={48}
            readOnly={locked || !!target}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              edit({ name: e.target.value })
            }}
          />
        </label>
        <label>
          <span>Description</span>
          <textarea
            aria-label="Description"
            className="draft-summary"
            maxLength={240}
            readOnly={locked}
            defaultValue={draft.summary}
            onChange={(e) => edit({ summary: e.target.value })}
          />
        </label>
        {!!draft.colors.length && (
          <div className="draft-colors" role="group" aria-label="Colours">
            {draft.colors.map((color) => (
              <span key={color} title={color}>
                <i style={{ background: color }} />
                {color.toUpperCase()}
              </span>
            ))}
          </div>
        )}
        {target?.ready && (
          <Changes before={target.detail} after={draft.detail} />
        )}
        <label>
          <span>Instructions for the agent</span>
          <textarea
            aria-label="Style instructions"
            className="draft-detail"
            readOnly={locked}
            defaultValue={draft.detail}
            onChange={(e) => edit({ detail: e.target.value })}
          />
        </label>
        <References chat={chat} locked={locked} warn={warn} />
        {project && !target && (
          <label className="draft-project">
            <input
              type="checkbox"
              disabled={locked}
              checked={!!draft.project}
              onChange={(e) => edit({ project: e.target.checked })}
            />
            Show in the # picker only in {project}
          </label>
        )}
      </div>
      {problem && <small role="alert">{problem}</small>}
      <div className="draft-actions">
        <button
          type="button"
          data-command="Save style"
          disabled={locked}
          className={canUse ? undefined : "main-action"}
          onClick={() => void save(false)}
        >
          {saving ? "Saving…" : target ? "Update style" : "Save style"}
        </button>
        {canUse && (
          <button
            type="button"
            className="main-action"
            disabled={locked}
            onClick={() => void save(true)}
          >
            {target ? "Update and use" : "Save and use"}
          </button>
        )}
      </div>
    </>
  )
}

function References({
  chat,
  locked,
  warn,
}: {
  chat: Chat
  locked: boolean
  warn: (text: string) => void
}) {
  if (!chat.references.length) return null
  return (
    <div className="draft-references" role="group" aria-label="References">
      <span>References</span>
      {chat.references.map((r) => (
        <div key={r.id} data-status={r.status}>
          <Icon icon={referenceIcon(r)} size={16} />
          {r.url ? (
            <button
              type="button"
              title={r.url}
              onClick={() => void window.chop.openLink(r.url!)}
            >
              {r.name}
            </button>
          ) : (
            <span title={r.name}>{r.name}</span>
          )}
          <button
            type="button"
            aria-label={"Remove " + r.name}
            disabled={locked}
            onClick={() =>
              window.chop
                .styleChat("removeReference", r.id)
                .catch((error) => warn(reason(error)))
            }
          >
            <Icon icon={Cancel01Icon} size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}

export function StyleChat({
  agent,
  picker,
  project,
  links,
  canUse,
  close,
  byHand,
  onSave,
}: {
  agent: PreviewAgent
  picker?: ReactNode
  project?: string
  links?: string[]
  canUse: boolean
  close: () => void
  byHand: () => void
  onSave: (style: Style, use: boolean) => void
}) {
  const [chat, setChat] = useState<Chat>()
  const [side, show] = useState<"chat" | "style">("chat")
  const [leaving, confirmReset] = useState(false)
  const [problem, warn] = useState("")
  const [starter, start] = useState(0)
  const log = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  useEffect(() => {
    let current = true
    const forget = window.chop.onStyleChat((next) => current && setChat(next))
    window.chop.styleChat("open").then(
      (next) => current && setChat((old) => old ?? next),
      (error) => current && warn(reason(error))
    )
    return () => {
      current = false
      forget()
    }
  }, [])
  useLayoutEffect(() => {
    const el = log.current
    if (el && following.current) el.scrollTop = el.scrollHeight
  }, [chat])
  const send = async (text: string, urls: string[], files: Attached[]) => {
    following.current = true
    setChat(
      await window.chop.sendStyleChat(
        {
          text,
          links: urls,
          agent,
          files: files.map(({ id, input }) => ({
            id,
            name: input.name,
            mime: "folder" in input ? "inode/directory" : input.type,
          })),
        },
        Object.fromEntries(
          files.map(({ id, input }) => [
            id,
            "folder" in input ? input.folder : input,
          ])
        )
      )
    )
    return true
  }
  const quick = (text: string) =>
    send(text, [], []).catch((error) => warn(reason(error)))
  if (!chat && !problem)
    return <WorkspacePage close={close}>{null}</WorkspacePage>
  const started = !!chat?.messages.length
  const last = chat?.messages.at(-1)
  const referencesOf = (ids: string[] = []) =>
    chat!.references.filter((r) => ids.includes(r.id))
  return (
    <WorkspacePage close={close}>
      <div
        className="style-chat"
        role="region"
        aria-label="Create style"
        data-started={started}
        data-side={side}
      >
        <div className="chat-heading">
          <h2>Create style</h2>
          {started && (
            <div className="chat-sides" role="group" aria-label="Show">
              <button
                type="button"
                aria-pressed={side === "chat"}
                onClick={() => show("chat")}
              >
                Chat
              </button>
              <button
                type="button"
                aria-pressed={side === "style"}
                onClick={() => show("style")}
              >
                Style
              </button>
            </div>
          )}
          {started &&
            (leaving ? (
              <span className="chat-confirm">
                Discard this chat and its style?
                <button
                  type="button"
                  autoFocus
                  onClick={() => confirmReset(false)}
                >
                  Keep
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={async () => {
                    confirmReset(false)
                    show("chat")
                    setChat(await window.chop.styleChat("reset"))
                  }}
                >
                  Discard
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="chat-reset"
                onClick={() => confirmReset(true)}
              >
                Start over
              </button>
            ))}
          <button
            type="button"
            aria-label="Close styles"
            title="Close. This chat stays here."
            onClick={close}
          >
            <Icon icon={Cancel01Icon} size={17} />
          </button>
        </div>
        <div className="chat-body">
          <div className="chat-side">
            {!started ? (
              <div className="chat-welcome">
                <Buddy size={76} />
                <h3>What should your style look like?</h3>
                <p>
                  Say it in your own words and show examples. Your agent looks
                  at them and writes the style with you.
                </p>
              </div>
            ) : (
              <div
                className="chat-log"
                role="log"
                aria-label="Conversation"
                tabIndex={0}
                ref={log}
                onScroll={(e) => {
                  const el = e.currentTarget
                  following.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 40
                }}
              >
                {chat!.messages.map((m, i) =>
                  m.role === "user" ? (
                    <div className="chat-said" key={i}>
                      {!!m.references?.length && (
                        <div className="chat-added">
                          {referencesOf(m.references).map((r) => (
                            <ReferenceChip key={r.id} reference={r} />
                          ))}
                        </div>
                      )}
                      {m.text && <p>{m.text}</p>}
                    </div>
                  ) : (
                    <article className="chat-reply reply" key={i}>
                      <Markdown skipHtml components={parts}>
                        {m.text}
                      </Markdown>
                      {m.changed && (
                        <button
                          type="button"
                          className="chat-changed"
                          onClick={() => show("style")}
                        >
                          <Icon icon={PaintbrushIcon} size={14} />
                          {chat!.messages
                            .slice(0, i)
                            .some((before) => before.changed)
                            ? "Style updated"
                            : "Style drafted"}
                        </button>
                      )}
                    </article>
                  )
                )}
                {chat!.running && (
                  <article className="chat-reply reply">
                    {chat!.text && (
                      <Markdown skipHtml components={parts}>
                        {chat!.text}
                      </Markdown>
                    )}
                    <div className="chat-working" role="status">
                      <Buddy mood="working" size={30} />
                      {chat!.activity || "Working"}…
                    </div>
                  </article>
                )}
                {!chat!.running && chat!.problem && (
                  <div className="chat-problem" role="alert">
                    <span>{chat!.problem}</span>
                    {last?.role === "user" && (
                      <button
                        type="button"
                        onClick={() =>
                          void window.chop
                            .styleChat("retry", agent)
                            .catch((error) => warn(reason(error)))
                        }
                      >
                        Try again
                      </button>
                    )}
                  </div>
                )}
                {!chat!.running && chat!.similar && (
                  <div
                    className="chat-similar"
                    role="group"
                    aria-label="Similar style"
                  >
                    <p>
                      This is close to your style <b>{chat!.similar.name}</b>.{" "}
                      {chat!.similar.why}
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          void window.chop
                            .styleChat("update", agent, chat!.similar!.id)
                            .catch((error) => warn(reason(error)))
                        }
                      >
                        Update the old one
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void window.chop
                            .styleChat("separate")
                            .catch((error) => warn(reason(error)))
                        }
                      >
                        Save as new
                      </button>
                    </div>
                  </div>
                )}
                {!chat!.running && !!chat!.replies.length && (
                  <div
                    className="chat-ideas"
                    role="group"
                    aria-label="Suggested replies"
                  >
                    {chat!.replies.map((r) => (
                      <button
                        type="button"
                        key={r}
                        onClick={() => void quick(r)}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {problem && <small role="alert">{problem}</small>}
            <Composer
              key={starter}
              busy={!!chat?.running}
              first={!started}
              picker={picker}
              links={started ? undefined : links}
              send={send}
              stop={() => void window.chop.styleChat("stop")}
            />
            {!started && (
              <>
                <div
                  className="chat-ideas"
                  role="group"
                  aria-label="Ideas to start from"
                >
                  {starters.map((idea) => (
                    <button
                      type="button"
                      key={idea}
                      onClick={() => {
                        // Put it in the box, so it can be changed first.
                        localStorage.setItem(
                          slot,
                          JSON.stringify({ ...readUnsent(), text: idea })
                        )
                        start(starter + 1)
                      }}
                    >
                      {idea}
                    </button>
                  ))}
                </div>
                <button type="button" className="chat-by-hand" onClick={byHand}>
                  <Icon icon={PencilEdit01Icon} size={14} />
                  Fill in the details yourself instead
                </button>
              </>
            )}
          </div>
          {started && (
            <div className="draft-side" role="region" aria-label="Your style">
              {chat!.draft ? (
                <DraftCard
                  key={chat!.id + chat!.draft.version}
                  chat={chat!}
                  draft={chat!.draft}
                  agent={agent}
                  project={project}
                  canUse={canUse}
                  onSaved={onSave}
                />
              ) : (
                <div className="draft-waiting" data-busy={chat!.running}>
                  <div />
                  <i />
                  <i />
                  <i />
                  <p>
                    {chat!.running
                      ? "Your style takes shape here."
                      : "Your style appears here after a reply."}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </WorkspacePage>
  )
}
