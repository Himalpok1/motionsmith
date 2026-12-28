import { styleTitle, styleHandle } from "../style-name.mjs"
import { StyleHeader } from "./StyleHeader"
import { WorkspacePage } from "./WorkspacePage"
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { Icon } from "./Icon"
import { SearchField } from "./SearchField"
import {
  Add01Icon,
  ArrowDown01Icon,
  Cancel01Icon,
  MoreHorizontalIcon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  PaintbrushIcon,
  Attachment01Icon,
  FolderAddIcon,
  Folder01Icon,
  Maximize01Icon,
  Minimize01Icon,
  Link01Icon,
} from "@hugeicons/core-free-icons"
import {
  builtinKind,
  samples,
  localAsset,
  type Style,
  type Asset,
  type LocalInput,
  type Message,
} from "./prompt"
import { Media } from "./Composer"
import { webAddress } from "./links"
import { type PreviewAgent, type StyleSuggestion } from "./library"
import { CaptionPreview, illustrate, StylePreview } from "./StylePreview"
import { StyleDetail } from "./StyleDetail"
import { StyleOverview } from "./StyleOverview"
import { SharedStyles } from "./SharedStyles"
import { ShareStyle } from "./ShareStyle"
import { StyleChat } from "./StyleChat"
import {
  byName,
  exampleMessage,
  groupsOf,
  kindOf,
  kinds,
  matchesStyle,
  sections,
  styleKey,
  token,
  type Kind,
} from "./style-kinds"
import { names } from "./providers"
import { ManageAssets } from "./assets"
import "./styles.css"

type View = Kind | "overview" | "shared"
// Formats, shots and effects are used as they are. Looks and styles can be
// edited.
const readyMade = (s: Style) => !!(s.format || s.effect || s.shot)

export type Seed = {
  create?: boolean
  suggestion?: StyleSuggestion
  videoId?: string
  cut?: boolean
  links?: string[]
  filter?: string
  asset?: Asset
  detail?: string
  look?: Record<string, string>
  sample?: string
}
export const ManageStyles = createContext<(seed?: Seed) => void>(() => {})
type Props = {
  agent: PreviewAgent
  // The button that changes the agent and its model.
  picker?: ReactNode
  projects?: string[]
  page?: boolean
  project?: string
  seed: Seed
  close: () => void
  onUseStyle?: (a: Asset) => void
  onExample?: (m: Message) => void
}

export function StyleBook({
  agent,
  picker,
  page,
  projects = [],
  seed,
  project,
  close,
  onUseStyle,
  onExample,
}: Props) {
  // A link from elsewhere can name one built-in item, or search saved styles.
  const [detail, setDetail] = useState(() =>
    seed.filter
      ? samples.find((s) => s.builtin && s.name === seed.filter)
      : undefined
  )
  const [view, setView] = useState<View>(() =>
    detail ? kindOf(detail) : seed.filter ? "mine" : "overview"
  )
  const [group, setGroup] = useState("")
  const manageAssets = useContext(ManageAssets)
  const [filter, search] = useState(detail ? "" : seed.filter || "")
  // Where the list was before a style was opened over it.
  const place = useRef(0)
  const [motionStyle, setMotionStyle] = useState<string>()
  const [scope, limit] = useState("")
  const [editing, edit] = useState<Partial<Style> | null>(null)
  const [trash, confirmTrash] = useState<Style>()
  const [sharing, share] = useState<Style>()
  const [problem, warn] = useState("")
  const [busy, working] = useState(false)
  async function change(s: Style, next: string | null) {
    if (busy) return
    working(true)
    warn("")
    try {
      let replacement: Style | undefined
      if (s.id) {
        await window.chop.changeStyle(s.id, next)
        if (next !== null) replacement = { ...s, project: next || undefined }
      } else {
        if (next !== null)
          replacement = await window.chop.saveStyle(
            { ...s, project: next || undefined, assets: [] },
            {}
          )
      }
      const index = samples.findIndex((item) =>
        s.id ? item.id === s.id : item === s
      )
      if (index !== -1)
        samples.splice(
          index,
          1,
          ...(replacement ? [{ ...samples[index], ...replacement }] : [])
        )
      limit("")
    } catch {
      warn(
        "Couldn’t update the style. Check for pending previews and folder access."
      )
    } finally {
      working(false)
      confirmTrash(undefined)
    }
  }
  const [saved, setSaved] = useState("")
  const pane = useRef<HTMLDivElement>(null)
  const pinNames = [
    ...new Set(samples.flatMap((s) => (s.project ? [s.project] : []))),
  ].sort()
  const collections = [
    { id: "all", label: "All projects" },
    { id: "global", label: "Across projects" },
    ...pinNames.map((name) => ({ id: "p:" + name, label: name })),
  ]
  const searching = !!filter.trim()
  const kind = kinds.find((k) => k.id === view)
  const shelf = samples.filter((s) => !kind || kindOf(s) === kind.id)
  const groups = kind ? groupsOf(shelf) : []
  const matches = shelf
    .filter(
      (s) =>
        !scope ||
        (scope === "global" ? !s.project : s.project === scope.slice(2))
    )
    .filter((s) => !group || s.group === group)
    .filter((s) => !searching || matchesStyle(s, filter))
    .sort((a, b) =>
      kindOf(a) === "mine" && kindOf(b) === "mine"
        ? Number(!!b.id) - Number(!!a.id) || a.name.localeCompare(b.name)
        : searching
          ? byName(filter)(a, b)
          : 0
    )
  // The overview has its own page. A search there looks through every kind.
  const shelves = kind
    ? sections(matches)
    : kinds
        .map((k) => ({
          group: k.label,
          items: matches.filter((s) => kindOf(s) === k.id),
        }))
        .filter((section) => section.items.length)

  function browse(next: View) {
    confirmTrash(undefined)
    limit("")
    setGroup("")
    setDetail(undefined)
    setView(next)
    pane.current?.querySelector(".page-results")?.scrollTo(0, 0)
  }
  function inspect(s: Style) {
    if (!s.builtin)
      return edit((s.id && samples.find((item) => item.id === s.id)) || s)
    const list = pane.current?.querySelector(".page-results")
    if (!detail) place.current = list?.scrollTop ?? 0
    setDetail(s)
  }
  function leaveDetail() {
    const name = detail?.name
    setDetail(undefined)
    requestAnimationFrame(() => {
      const list = pane.current?.querySelector(".page-results")
      list?.scrollTo(0, place.current)
      list
        ?.querySelector<HTMLElement>(`[data-style="${CSS.escape(name || "")}"]`)
        ?.closest("article, button")
        ?.querySelector<HTMLElement>(".style-summary")
        ?.focus({ preventScroll: true })
    })
  }

  function reset() {
    search("")
    limit("")
    setGroup("")
  }
  function insertStyle(s: Style) {
    onUseStyle?.(token(s))
  }
  const tryExample = onExample && ((s: Style) => onExample(exampleMessage(s)))
  if (
    !page &&
    (seed.create || seed.asset || seed.detail || seed.sample || seed.suggestion)
  ) {
    return (
      <StyleEditor
        agent={agent}
        picker={picker}
        seed={seed}
        project={project}
        selected={
          seed.suggestion ?? {
            detail: seed.detail ?? seed.asset?.note,
            links: seed.asset?.url ? [seed.asset.url] : seed.links,
          }
        }
        close={close}
        onSave={(s, use) => {
          close()
          if (use) insertStyle(s)
        }}
        onUseStyle={onUseStyle}
      />
    )
  }
  const tabs = (
    <div className="style-tabs" role="group" aria-label="Style library views">
      {[
        { id: "overview" as const, label: "Overview" },
        ...kinds,
        { id: "shared" as const, label: "Shared" },
      ].map(({ id, label }) => (
        <button key={id} aria-pressed={view === id} onClick={() => browse(id)}>
          {label}
        </button>
      ))}
    </div>
  )
  return (
    <div
      className="style-browser"
      ref={pane}
      onKeyDown={(e) => {
        if (
          e.key !== "Escape" ||
          editing ||
          sharing ||
          view === "shared" ||
          e.nativeEvent.isComposing
        )
          return
        if (trash) confirmTrash(undefined)
        else if (detail) leaveDetail()
        else if (filter || scope || group) reset()
        else close()
      }}
    >
      <StyleHeader
        tabs={tabs}
        actions={
          <button
            className="new-style"
            data-command="New style"
            onClick={() => edit({})}
          >
            <Icon icon={Add01Icon} strokeWidth={2.3} size={16} />
            New style
          </button>
        }
      >
        <SearchField
          autoFocus
          placeholder={
            view === "shared"
              ? "Search shared styles"
              : kind && view !== "mine"
                ? "Search " + kind.label.toLowerCase()
                : "Search styles"
          }
          command="Search styles"
          value={filter}
          onChange={(value) => {
            setDetail(undefined)
            search(value)
          }}
        />
        {view === "mine" && pinNames.length > 0 && (
          <button
            className="style-scope"
            aria-label="Style collection"
            data-command="Choose style collection"
            aria-haspopup="menu"
            onClick={async () => {
              const id = await window.chop.menu(
                collections.map((c) => ({
                  ...c,
                  checked: c.id === (scope || "all"),
                }))
              )
              if (id !== null) limit(id === "all" ? "" : id)
            }}
          >
            <span>
              {collections.find((c) => c.id === scope)?.label || "All projects"}
            </span>
            <Icon icon={ArrowDown01Icon} size={14} />
          </button>
        )}
      </StyleHeader>
      <div className="page-results scroll-fade">
        {problem && <p role="alert">{problem}</p>}
        {view === "shared" ? (
          <SharedStyles
            search={filter}
            onShare={share}
            onAdded={(s) => {
              reset()
              setSaved(s.id!)
              browse("mine")
            }}
          />
        ) : detail ? (
          <StyleDetail
            style={detail}
            open={inspect}
            back={leaveDetail}
            from={searching ? "Results" : (kind?.label ?? "Overview")}
            onUse={onUseStyle && (() => insertStyle(detail))}
            onExample={
              tryExample && detail.example
                ? () => tryExample(detail)
                : undefined
            }
            onCopy={readyMade(detail) ? undefined : () => edit(detail)}
          />
        ) : !kind && !searching ? (
          <StyleOverview
            browse={browse}
            open={inspect}
            onUse={onUseStyle && insertStyle}
            onExample={tryExample}
          />
        ) : (
          <>
            {kind && !searching && (
              <div className="kind-intro">
                <p>{kind.about}</p>
                {groups.length > 1 && (
                  <div role="group" aria-label="Groups" className="style-chips">
                    {["", ...groups].map((name) => (
                      <button
                        key={name}
                        aria-pressed={group === name}
                        onClick={() => setGroup(name)}
                      >
                        {name || "All"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {shelves.map((section) => (
              <section
                key={section.group}
                aria-label={section.group || undefined}
              >
                {section.group && !group && (
                  <h3 className="group-name">
                    {section.group}
                    <small>{section.items.length}</small>
                  </h3>
                )}
                <div className="catalog">
                  {section.items.map((s) => {
                    const canUse =
                      !!onUseStyle && (!s.project || s.project === project)
                    const title = s.displayName || s.name
                    const open = () => inspect(s)
                    async function menu() {
                      if (busy) return
                      const result = await window.chop.menu([
                        ...(canUse
                          ? [
                              {
                                id: "use",
                                label:
                                  "Use " +
                                  (readyMade(s) ? builtinKind(s) : "Style"),
                              },
                            ]
                          : []),
                        ...(s.builtin
                          ? [{ id: "open", label: "See Details" }]
                          : []),
                        ...(readyMade(s)
                          ? []
                          : [
                              {
                                id: "edit",
                                label: s.builtin
                                  ? "Make My Own Version…"
                                  : "Edit Style…",
                              },
                            ]),
                        ...(readyMade(s)
                          ? []
                          : [{ id: "asset", label: "Create an Asset…" }]),
                        ...(s.id
                          ? [{ id: "share", label: "Share Publicly…" }]
                          : []),
                        ...(!s.builtin && (projects.length || s.project)
                          ? [
                              {
                                label: "Move to Project",
                                children: ["", ...projects].map((p) => ({
                                  id: "move:" + p,
                                  label: p || "Across Projects",
                                  checked: p === (s.project || ""),
                                })),
                              },
                            ]
                          : []),
                        ...(s.builtin
                          ? []
                          : [
                              { label: "-" },
                              {
                                id: "trash",
                                label: s.id
                                  ? "Move Style to Trash…"
                                  : "Remove Style…",
                              },
                            ]),
                      ])
                      if (result === "use") insertStyle(s)
                      if (result === "open") open()
                      if (result === "edit") edit(s)
                      if (result === "asset")
                        manageAssets({ create: true, style: s })
                      if (result === "share") share(s)
                      if (result === "trash") confirmTrash(s)
                      if (
                        result?.startsWith("move:") &&
                        result.slice(5) !== (s.project || "")
                      )
                        await change(s, result.slice(5))
                    }
                    return (
                      <article
                        className="style-card"
                        onContextMenu={(e) => {
                          e.preventDefault()
                          void menu()
                        }}
                        key={styleKey(s)}
                        data-style={s.name}
                        data-saved={!!saved && saved === s.id}
                      >
                        <button
                          className="style-summary"
                          onMouseEnter={() => {
                            if (
                              !matchMedia("(prefers-reduced-motion: reduce)")
                                .matches
                            )
                              setMotionStyle(s.id || s.name)
                          }}
                          onMouseLeave={() => setMotionStyle(undefined)}
                          onFocus={() => {
                            if (
                              !matchMedia("(prefers-reduced-motion: reduce)")
                                .matches
                            )
                              setMotionStyle(s.id || s.name)
                          }}
                          onBlur={() => setMotionStyle(undefined)}
                          aria-label={(s.builtin ? "Open " : "Edit ") + title}
                          onClick={open}
                        >
                          <StylePreview
                            style={s}
                            animate={(s.id || s.name) === motionStyle}
                          />
                          <span className="style-copy">
                            <b title={"#" + s.name}>{title}</b>
                            <span title={s.detail}>
                              {s.summary ||
                                s.detail ||
                                s.assets?.map((a) => a.name).join(" · ") ||
                                s.links?.[0]}
                            </span>
                          </span>
                        </button>
                        <div className="style-actions">
                          <small className="style-meta">
                            {s.project && (
                              <span title={s.project}>
                                <Icon icon={Folder01Icon} size={14} />
                                <span>{s.project}</span>
                              </span>
                            )}
                            {!!s.links?.length && (
                              <span
                                title={s.links.join("\n")}
                                aria-label={
                                  s.links.length === 1
                                    ? "1 link"
                                    : s.links.length + " links"
                                }
                              >
                                <Icon icon={Link01Icon} size={14} />
                                <span>
                                  {!s.project && s.links.length === 1
                                    ? webAddress(s.links[0])?.hostname.replace(
                                        /^www\./,
                                        ""
                                      ) || "1 link"
                                    : s.links.length}
                                </span>
                              </span>
                            )}
                            {!!s.assets?.length && (
                              <span
                                title={s.assets.map((a) => a.name).join("\n")}
                                aria-label={
                                  s.assets.length === 1
                                    ? "1 file"
                                    : s.assets.length + " files"
                                }
                              >
                                <Icon icon={Attachment01Icon} size={14} />
                                {s.assets.length}
                              </span>
                            )}
                            {!s.project &&
                              !s.links?.length &&
                              !s.assets?.length && (
                                <span title={"#" + s.name}>
                                  <span>#{s.name}</span>
                                </span>
                              )}
                          </small>
                          {trash === s ? (
                            <>
                              <span>
                                {s.id ? "Move to Trash?" : "Remove style?"}
                              </span>
                              <button
                                autoFocus
                                onClick={() => confirmTrash(undefined)}
                              >
                                Cancel
                              </button>
                              <button
                                disabled={busy}
                                className="danger"
                                onClick={() => change(s, null)}
                              >
                                {s.id ? "Move to Trash" : "Remove"}
                              </button>
                            </>
                          ) : (
                            <>
                              {canUse && (
                                <button
                                  className="style-use"
                                  aria-label={"Use " + title}
                                  onClick={() => insertStyle(s)}
                                >
                                  Use
                                </button>
                              )}
                              <button
                                className="style-more"
                                disabled={busy}
                                aria-label={"Actions for style " + title}
                                aria-haspopup="menu"
                                onClick={menu}
                              >
                                <Icon icon={MoreHorizontalIcon} size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            ))}
            {!matches.length && (
              <div className="style-empty">
                {shelf.length ? (
                  <>
                    <p>No matching styles</p>
                    <button className="pill" onClick={reset}>
                      Clear filters
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      No saved styles yet. Create a style or start from one of
                      the motion looks.
                    </p>
                    <button className="pill" onClick={() => browse("looks")}>
                      Browse motion looks
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {sharing && (
        <ShareStyle
          style={sharing}
          close={() => share(undefined)}
          done={() => {
            share(undefined)
            reset()
            browse("shared")
          }}
        />
      )}
      {editing && (
        <StyleEditor
          agent={agent}
          picker={picker}
          seed={{}}
          selected={editing}
          close={() => edit(null)}
          project={project}
          onUseStyle={
            onUseStyle && (!editing.project || editing.project === project)
              ? onUseStyle
              : undefined
          }
          onSave={(s, use) => {
            edit(null)
            if (use) {
              insertStyle(s)
              return
            }
            reset()
            setSaved(s.id!)
            browse("mine")
            requestAnimationFrame(() =>
              pane.current
                ?.querySelector('[data-saved="true"]')
                ?.scrollIntoView({ block: "nearest" })
            )
          }}
        />
      )}
    </div>
  )
}

type EditorProps = Props & {
  selected: Partial<Style>
  onSave: (style: Style, use: boolean) => void
}
// A style that starts from nothing starts with a conversation. One that has
// something to edit opens in the form.
function StyleEditor(props: EditorProps) {
  const { selected, seed } = props
  const [byHand, fillIn] = useState(
    !!(
      selected.id ||
      selected.name ||
      selected.detail ||
      seed.asset ||
      seed.sample ||
      seed.suggestion
    )
  )
  if (byHand) return <StyleForm {...props} />
  return (
    <StyleChat
      agent={props.agent}
      picker={props.picker}
      project={props.project}
      links={selected.links}
      canUse={!!props.onUseStyle}
      close={props.close}
      byHand={() => fillIn(true)}
      onSave={props.onSave}
    />
  )
}

function StyleForm({
  agent,
  seed,
  project,
  selected,
  onUseStyle,
  close,
  onSave,
}: EditorProps) {
  const originalTitle = selected.displayName || selected.name || ""
  const [title, setTitle] = useState(originalTitle)
  // Keep existing mentions stable when saving unrelated changes.
  const handleFor = (value: string) =>
    selected.name && styleTitle(value) === originalTitle
      ? selected.name
      : styleHandle(value)
  const [links, setLinks] = useState<string[]>(selected.links || [])
  const [expanded, enlarge] = useState(false)
  const [viewing, view] = useState<Asset | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!viewing) opener.current?.focus({ preventScroll: true })
  }, [viewing])
  const [linkDraft, setLinkDraft] = useState("")
  const [removed, remove] = useState<string[]>([])
  const [error, warn] = useState("")
  const [busy, working] = useState(false)
  const original = selected.id && samples.find((s) => s.id === selected.id)
  const suggestion = seed.suggestion
  const heading = suggestion
    ? original
      ? "Review style update"
      : "Review new style"
    : selected.builtin
      ? "Make it your own"
      : selected.name
        ? "Edit style"
        : "Create style"
  const pin = selected.project || project
  const preview = selected.sample || seed.sample
  const [uploads, setUploads] = useState<Asset[]>([])
  const filesInput = useRef<HTMLInputElement>(null)
  const attachments: Asset[] = [
    ...(selected.assets || []).filter((a) => !removed.includes(a.id)),
    ...(seed.asset &&
    !removed.includes(seed.asset.id) &&
    (seed.asset.media ||
      seed.asset.download ||
      seed.asset.file ||
      seed.asset.folder)
      ? [seed.asset]
      : []),
    ...uploads,
  ]
  const visuals = attachments.filter((a) =>
    /^(image|video)\//.test(a.file?.type || a.mime || "")
  )
  const generated =
    selected.cover &&
    selected.cover !== "none" &&
    !selected.assets?.some((a) => a.media === selected.cover)
  const [cover, setCover] = useState(() =>
    generated
      ? "keep"
      : visuals.find((a) => !selected.cover || a.media === selected.cover)
          ?.id || (!selected.cover && seed.cut ? "cut" : "none")
  )
  const choice =
    ["none", "keep", "agent", "cut"].includes(cover) ||
    visuals.some((a) => a.id === cover)
      ? cover
      : "none"
  const agentName =
    agent.provider === "api" ? "your model" : names[agent.provider]
  const [choosingPreview, setChoosingPreview] = useState(false)
  const previewChoices = [
    { id: "none", label: "Icon only" },
    ...(seed.cut ? [{ id: "cut", label: "Frame from this cut" }] : []),
    ...(generated ? [{ id: "keep", label: "Keep current preview" }] : []),
    ...visuals.map((a, i) => ({ id: "asset:" + i, label: a.name })),
    { id: "agent", label: "Generate with " + agentName },
  ]
  const visual = visuals.find((a) => a.id === choice)
  const withSource = (a: Asset) =>
    a.src || !a.media || !selected.id
      ? a
      : { ...a, src: "chop://styles/" + selected.id + "/" + a.media }
  function addFiles(files: LocalInput[]) {
    const next = files.map((input) => localAsset(input, true))
    setUploads((old) => [...old, ...next])
    if (choice === "none" && !visuals.length) {
      const first = next.find((a) => /^(image|video)\//.test(a.mime || ""))
      if (first) setCover(first.id)
    }
  }
  function includeLink() {
    if (!linkDraft.trim()) return links
    const link = webAddress(linkDraft.trim())
    if (!link) {
      warn("Enter an http or https link.")
      return
    }
    const next = [...new Set([...links, link.href])]
    setLinks(next)
    setLinkDraft("")
    warn("")
    return next
  }
  const choiceId = visuals.some((v) => v.id === choice)
    ? "asset:" + visuals.findIndex((v) => v.id === choice)
    : choice
  return (
    <WorkspacePage
      close={() => {
        if (viewing) view(null)
        else if (!busy) close()
      }}
    >
      {viewing && (
        <div
          className="stylebook reference-view style-reference"
          role="region"
          aria-label="Style reference"
        >
          <div>
            <div className="row">
              <h2 title={viewing.name}>{viewing.name}</h2>
              <button className="pill" autoFocus onClick={() => view(null)}>
                Done
              </button>
            </div>
            <div className="pool-player">
              <Media asset={viewing} player />
            </div>
          </div>
        </div>
      )}
      <div
        hidden={!!viewing}
        className="stylebook style-editor"
        role="region"
        aria-label={heading}
      >
        <div>
          <div className="row">
            <h2>{heading}</h2>
            <button aria-label="Close styles" disabled={busy} onClick={close}>
              <Icon icon={Cancel01Icon} size={17} />
            </button>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const references = includeLink()
              if (!references) return
              const fields = new FormData(e.currentTarget)
              const displayName = styleTitle(String(fields.get("name")))
              const name = handleFor(displayName)
              if (!name) {
                warn("Include a letter or number in the style name.")
                return
              }
              const action = (
                e.nativeEvent as SubmitEvent
              ).submitter?.getAttribute("value")
              if (
                samples.some(
                  (s) =>
                    s.name.toLowerCase() === name.toLowerCase() &&
                    s !== selected &&
                    (!selected.id || s.id !== selected.id)
                )
              ) {
                warn("Choose a different style name.")
                return
              }
              const files: Record<string, File | string> = {}
              const assets: Asset[] = []
              for (const item of attachments) {
                if (!item.file && !item.folder && item !== seed.asset) continue
                const { file, folder, ...asset } = item
                const source = file ?? folder
                if (source) files[item.id] = source
                assets.push(asset)
              }
              working(true)
              try {
                const style = await window.chop.saveStyle(
                  {
                    id: selected.id,
                    version: selected.version,
                    proposal: suggestion?.proposal,
                    originVideo: selected.originVideo || seed.videoId,
                    summary: String(fields.get("summary")).trim(),
                    links: references,
                    removed,
                    cover: choice === "agent" ? "none" : choice,
                    displayName,
                    project:
                      suggestion && original
                        ? selected.project
                        : fields.get("favorite")
                          ? pin
                          : undefined,
                    sample: selected.sample || seed.sample,
                    look: selected.look || seed.look,
                    name,
                    detail: String(fields.get("detail")),
                    assets,
                  },
                  files
                )
                const index = samples.findIndex(
                  (s) => s.id === style.id || s === selected
                )
                if (index === -1) samples.push(style)
                else samples.splice(index, 1, style)
                if (choice === "agent") void illustrate(style, agent)
                onSave(style, action === "use")
              } catch (e) {
                warn(String(e).split("Error: ").at(-1)!)
              } finally {
                working(false)
              }
            }}
          >
            <div className="style-fields scroll-fade">
              {suggestion?.reason && (
                <div className="learned">
                  <Icon icon={PaintbrushIcon} size={16} />
                  {suggestion.reason}
                </div>
              )}
              <div className="style-identity">
                <div
                  className="style-thumbnail"
                  data-expanded={expanded && (!!visual || choice === "keep")}
                >
                  {visual ? (
                    <Media asset={withSource(visual)} />
                  ) : choice === "keep" ? (
                    <StylePreview style={selected as Style} />
                  ) : (
                    <Icon icon={PaintbrushIcon} size={25} />
                  )}
                  {(visual || choice === "keep") && (
                    <button
                      type="button"
                      aria-label={
                        expanded ? "Shrink preview" : "Enlarge preview"
                      }
                      title={expanded ? "Shrink preview" : "Enlarge preview"}
                      aria-expanded={expanded}
                      onClick={() => enlarge(!expanded)}
                    >
                      <Icon
                        icon={expanded ? Minimize01Icon : Maximize01Icon}
                        size={15}
                      />
                    </button>
                  )}
                </div>
                <label>
                  <span className="style-name-heading">
                    Style name
                    {title && <small aria-hidden>#{handleFor(title)}</small>}
                  </span>
                  <input
                    required
                    autoFocus
                    name="name"
                    placeholder="My style"
                    maxLength={48}
                    onChange={(e) => setTitle(e.target.value)}
                    defaultValue={originalTitle}
                  />
                </label>
                <label>
                  Description
                  <input
                    name="summary"
                    maxLength={240}
                    defaultValue={selected.summary}
                    placeholder="How to recognize this style"
                  />
                </label>
              </div>
              {suggestion && original ? (
                <div className="proposal-scope">
                  <span>
                    {original.displayName || original.name} ·{" "}
                    {original.project || "All projects"}
                  </span>
                  {(original.name !== selected.name ||
                    original.project !== selected.project) && (
                    <>
                      <Icon icon={ArrowRight01Icon} size={14} />
                      <b>
                        {selected.displayName || selected.name} ·{" "}
                        {selected.project || "All projects"}
                      </b>
                    </>
                  )}
                </div>
              ) : (
                pin && (
                  <label className="favorite">
                    <input
                      type="checkbox"
                      name="favorite"
                      defaultChecked={!!selected.project}
                    />{" "}
                    Show in the # picker only in {pin}
                    <small>
                      Agents can still consult this style in other projects.
                    </small>
                  </label>
                )
              )}
              {preview && (
                <CaptionPreview
                  look={selected.look || seed.look}
                  sample={preview}
                />
              )}
              {suggestion && original && (
                <details className="old-style">
                  <summary>
                    <Icon icon={ArrowRight01Icon} size={14} /> Current
                    instructions
                  </summary>
                  <div>{original.detail}</div>
                </details>
              )}
              <label>
                Style instructions
                <textarea
                  name="detail"
                  rows={5}
                  placeholder="What should the agent carry over when you use this style?"
                  defaultValue={selected.detail}
                />
              </label>
              <section
                className="style-sources"
                aria-label="Style references"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (e.dataTransfer.files.length)
                    addFiles([...e.dataTransfer.files])
                  else
                    setLinkDraft(
                      e.dataTransfer.getData("text/uri-list") ||
                        e.dataTransfer.getData("text/plain")
                    )
                }}
              >
                <div className="row">
                  <span>References</span>
                  <button
                    type="button"
                    onClick={() => filesInput.current?.click()}
                  >
                    <Icon icon={Attachment01Icon} size={14} /> Add files
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        addFiles(await window.chop.folders())
                      } catch {
                        warn(
                          "Couldn’t attach the folder. Check folder access and try again."
                        )
                      }
                    }}
                  >
                    <Icon icon={FolderAddIcon} size={14} /> Add folder
                  </button>
                  <input
                    ref={filesInput}
                    type="file"
                    name="attachments"
                    hidden
                    multiple
                    onChange={(e) => {
                      addFiles(Array.from(e.target.files || []))
                      e.target.value = ""
                    }}
                  />
                </div>
                {links.map((href) => (
                  <div className="style-source" key={href}>
                    <Icon icon={Link01Icon} size={16} />
                    <button
                      className="source-url"
                      type="button"
                      title={href}
                      onClick={() => window.chop.openLink(href)}
                    >
                      <span>{href}</span>
                      <Icon icon={ArrowUpRight01Icon} size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={"Remove " + href}
                      onClick={() => setLinks(links.filter((l) => l !== href))}
                    >
                      <Icon icon={Cancel01Icon} size={14} />
                    </button>
                  </div>
                ))}
                {attachments.map((a) => (
                  <div className="style-source" key={a.id}>
                    {visuals.includes(a) ? (
                      <button
                        className="view-source"
                        type="button"
                        title={"View " + a.name}
                        aria-label={"View " + a.name}
                        onClick={(e) => {
                          opener.current = e.currentTarget
                          view(withSource(a))
                        }}
                      >
                        <span className="source-thumb">
                          <Media asset={withSource(a)} />
                        </span>
                        <span>
                          {a.url && a.mime?.startsWith("video/")
                            ? "Still from " + a.name
                            : a.name}
                        </span>
                      </button>
                    ) : (
                      <span title={a.name}>{a.name}</span>
                    )}
                    <button
                      type="button"
                      aria-label={"Remove " + a.name}
                      onClick={() => {
                        remove([...removed, a.id])
                        setUploads((old) =>
                          old.filter((item) => item.id !== a.id)
                        )
                        if (a.id === cover) setCover("none")
                      }}
                    >
                      <Icon icon={Cancel01Icon} size={14} />
                    </button>
                  </div>
                ))}
                <div className="style-link-entry">
                  <input
                    aria-label="Style reference link"
                    type="url"
                    inputMode="url"
                    placeholder="Paste a reference link…"
                    value={linkDraft}
                    onChange={(e) => setLinkDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        includeLink()
                      }
                    }}
                  />
                  {linkDraft && (
                    <button type="button" onClick={includeLink}>
                      Add
                    </button>
                  )}
                </div>
              </section>
              <label>
                Preview
                <button
                  type="button"
                  className="preview-choice"
                  aria-haspopup="menu"
                  aria-label="Style preview"
                  aria-expanded={choosingPreview}
                  onClick={async () => {
                    setChoosingPreview(true)
                    const id = await window.chop
                      .menu(
                        previewChoices.map((o) => ({
                          ...o,
                          checked: o.id === choiceId,
                        }))
                      )
                      .finally(() => setChoosingPreview(false))
                    if (id)
                      setCover(
                        id.startsWith("asset:")
                          ? visuals[Number(id.slice(6))].id
                          : id
                      )
                  }}
                >
                  <span>
                    {previewChoices.find((o) => o.id === choiceId)?.label}
                  </span>
                  <Icon icon={ArrowDown01Icon} size={15} />
                </button>
              </label>
              {choice === "agent" && (
                <small>
                  {agent.provider === "api"
                    ? "Shares these instructions with the model you chose."
                    : `Uses your ${agentName} plan and shares these instructions and files with ${agentName}.`}
                </small>
              )}
            </div>
            {error && <small role="alert">{error}</small>}
            <div className="row">
              <button type="button" disabled={busy} onClick={close}>
                Cancel
              </button>
              <button
                type="submit"
                className="pill"
                disabled={busy}
                data-command="Save style"
              >
                {busy
                  ? "Saving…"
                  : suggestion && original
                    ? "Update style"
                    : "Save style"}
              </button>
              {onUseStyle && !suggestion && (
                <button type="submit" value="use" disabled={busy}>
                  Save and use
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </WorkspacePage>
  )
}
