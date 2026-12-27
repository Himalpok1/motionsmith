import { useEffect, useRef, useState } from "react"
import {
  ArrowDown01Icon,
  ArrowLeft02Icon,
  Cancel01Icon,
  ImageAdd01Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { StylePicker } from "./StylePicker"
import { StylePreview } from "./StylePreview"
import { WorkspacePage } from "./WorkspacePage"
import {
  agentName,
  assetKinds,
  assetStyles,
  fileSrc,
  problemOf,
  styleOf,
  type AssetKind,
  type StyleAsset,
  type StyleRef,
} from "./assets"
import type { PreviewAgent } from "./library"
import type { Style } from "./prompt"

const accepted = ["image/svg+xml", "image/png", "image/jpeg", "image/webp"]
const maxFiles = 12
type Picture = { id: string; name: string; src: string; file?: File }
type Draft = {
  mode: "draw" | "pictures"
  style?: StyleRef
  kind: AssetKind
  name: string
  request: string
  versions: string
  summary: string
  notes: string
  pictures: Picture[]
}
// An unfinished asset is still there after a look at another page.
let unfinished: Draft | undefined

const refOf = (s: Style): StyleRef => ({
  id: s.id,
  name: s.name,
  title: s.displayName || s.name,
})
const hints: Record<AssetKind, string> = {
  character:
    "A curious fox in her thirties, teal scarf, round glasses, full body, facing right",
  object: "An old brass telescope on a wooden tripod, seen from the side",
  background: "A quiet harbour at dusk, boats far away, open water in front",
  icon: "A battery that is half full",
  other: "A hand-drawn arrow that curls once before it points right",
}

export function AssetEditor({
  agent,
  asset,
  style: wanted,
  close,
  onSaved,
}: {
  agent: PreviewAgent
  asset?: StyleAsset
  style?: Style
  close: () => void
  // Without an id while an agent still draws it.
  onSaved: (id?: string) => void
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    asset
      ? {
          mode: "pictures",
          style: asset.style,
          kind: asset.kind,
          name: asset.name,
          request: "",
          versions: "",
          summary: asset.summary,
          notes: asset.notes,
          pictures: asset.files.map((f) => ({
            id: f.id,
            name: f.name,
            src: fileSrc(asset, f.media),
          })),
        }
      : {
          mode: "draw",
          kind: "character",
          name: "",
          request: "",
          versions: "",
          summary: "",
          notes: "",
          pictures: [],
          ...unfinished,
          ...(wanted && { style: refOf(wanted) }),
        }
  )
  const [choosing, choose] = useState(false)
  const [error, warn] = useState("")
  const [busy, working] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const change = (patch: Partial<Draft>) => {
    warn("")
    setDraft((old) => ({ ...old, ...patch }))
  }
  const finished = useRef(false)
  useEffect(() => {
    if (!asset && !finished.current) unfinished = draft
  }, [asset, draft])
  const { mode, kind, pictures } = draft
  const style = draft.style && styleOf(draft.style)
  const drawing = mode === "draw"
  const ready =
    !!draft.style &&
    !!draft.name.trim() &&
    (drawing ? !!draft.request.trim() : pictures.length > 0)

  function add(files: File[]) {
    const usable = files.filter((f) => accepted.includes(f.type))
    const added = usable.slice(0, maxFiles - pictures.length)
    const first = added[0]
    change({
      mode: "pictures",
      pictures: [
        ...pictures,
        ...added.map((file) => ({
          id: crypto.randomUUID(),
          name: file.name.replace(/\.\w+$/, "").slice(0, 60),
          src: URL.createObjectURL(file),
          file,
        })),
      ],
      ...(first &&
        !draft.name.trim() && {
          name: first.name.replace(/\.\w+$/, "").slice(0, 60),
        }),
    })
    if (usable.length < files.length)
      warn("Only SVG, PNG, JPEG and WebP pictures can be added.")
    else if (added.length < usable.length)
      warn("An asset can have up to " + maxFiles + " pictures.")
  }
  function patch(id: string, name: string) {
    change({
      pictures: pictures.map((p) => (p.id === id ? { ...p, name } : p)),
    })
  }
  async function submit() {
    if (busy) return
    if (!draft.style) return warn("Choose a style first.")
    if (!ready) return
    working(true)
    warn("")
    const { id, name } = draft.style
    const common = {
      name: draft.name.trim(),
      kind,
      style: { id, name },
    }
    try {
      let saved: string | undefined
      if (drawing)
        await window.chop.drawStyleAsset(
          { ...common, request: draft.request, versions: draft.versions },
          agent
        )
      else {
        const sources: Record<string, File> = {}
        for (const p of pictures) if (p.file) sources[p.id] = p.file
        const result = await window.chop.saveStyleAsset(
          {
            ...common,
            id: asset?.id,
            summary: draft.summary,
            notes: draft.notes,
            files: pictures.map((p) => ({
              id: p.id,
              name: p.name,
              file: p.file?.name,
            })),
          },
          sources
        )
        saved = result.id
        for (const p of pictures) if (p.file) URL.revokeObjectURL(p.src)
      }
      finished.current = true
      if (!asset) unfinished = undefined
      onSaved(saved)
    } catch (e) {
      warn(problemOf(e))
      working(false)
    }
  }
  const heading = asset ? "Edit asset" : "New asset"
  return (
    <WorkspacePage close={() => !busy && close()}>
      <div
        className="stylebook style-editor asset-editor"
        role="region"
        aria-label={heading}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (e.dataTransfer.files.length) add([...e.dataTransfer.files])
        }}
      >
        <div>
          <div className="row">
            <h2>{heading}</h2>
            <button aria-label="Close" disabled={busy} onClick={close}>
              <Icon icon={Cancel01Icon} size={17} />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
            onKeyDown={(e) => {
              if (e.metaKey && e.key === "Enter") void submit()
            }}
          >
            <div className="style-fields scroll-fade">
              <div className="asset-field">
                <span>Style</span>
                <button
                  type="button"
                  className="asset-style-choice"
                  aria-label={
                    "Style: " +
                    (style
                      ? style.displayName || style.name
                      : (draft.style?.title ?? "none"))
                  }
                  aria-haspopup="dialog"
                  autoFocus={!draft.style}
                  onClick={() => choose(true)}
                >
                  {style && <StylePreview style={style} compact />}
                  <span>
                    <b>
                      {style
                        ? style.displayName || style.name
                        : (draft.style?.title ?? "Choose a style")}
                    </b>
                    <small>
                      {style?.summary ||
                        "The asset is made to fit videos in this style."}
                    </small>
                  </span>
                  <Icon icon={ArrowDown01Icon} size={15} />
                </button>
              </div>
              <div className="asset-pair">
                <label>
                  Name
                  <input
                    required
                    autoFocus={!!draft.style}
                    maxLength={60}
                    placeholder="Mia the fox"
                    value={draft.name}
                    onChange={(e) => change({ name: e.target.value })}
                  />
                </label>
                <div className="asset-field">
                  <span>Kind</span>
                  <div role="group" aria-label="Kind" className="style-chips">
                    {assetKinds.map((k) => (
                      <button
                        type="button"
                        key={k.id}
                        aria-pressed={kind === k.id}
                        onClick={() => change({ kind: k.id })}
                      >
                        {k.one}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {!asset && (
                <div
                  className="asset-ways"
                  role="group"
                  aria-label="How to make it"
                >
                  <button
                    type="button"
                    aria-pressed={drawing}
                    onClick={() => change({ mode: "draw" })}
                  >
                    Describe it
                  </button>
                  <button
                    type="button"
                    aria-pressed={!drawing}
                    onClick={() => change({ mode: "pictures" })}
                  >
                    Use my pictures
                  </button>
                </div>
              )}
              {drawing ? (
                <>
                  <label>
                    What does it look like?
                    <textarea
                      rows={4}
                      maxLength={4000}
                      placeholder={hints[kind]}
                      value={draft.request}
                      onChange={(e) => change({ request: e.target.value })}
                    />
                  </label>
                  <label>
                    Poses or versions, if you want more than one
                    <input
                      maxLength={240}
                      placeholder={
                        kind === "character"
                          ? "Standing, waving, surprised"
                          : "Open, closed"
                      }
                      value={draft.versions}
                      onChange={(e) => change({ versions: e.target.value })}
                    />
                  </label>
                </>
              ) : (
                <>
                  <div className="asset-field">
                    <span>Pictures</span>
                    <div className="asset-pictures">
                      {pictures.map((p, i) => (
                        <figure key={p.id}>
                          <span className="asset-art">
                            <img src={p.src} alt="" draggable={false} />
                          </span>
                          <input
                            aria-label={"Name of picture " + (i + 1)}
                            maxLength={60}
                            value={p.name}
                            onChange={(e) => patch(p.id, e.target.value)}
                          />
                          {i === 0 ? (
                            pictures.length > 1 && <small>Main</small>
                          ) : (
                            <button
                              type="button"
                              className="asset-first"
                              aria-label={"Move " + p.name + " forward"}
                              title="Move forward. The first picture is the main one."
                              onClick={() => {
                                const next = [...pictures]
                                next.splice(i - 1, 2, p, pictures[i - 1])
                                change({ pictures: next })
                              }}
                            >
                              <Icon icon={ArrowLeft02Icon} size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="asset-remove"
                            aria-label={"Remove " + p.name}
                            onClick={() =>
                              change({
                                pictures: pictures.filter((o) => o !== p),
                              })
                            }
                          >
                            <Icon icon={Cancel01Icon} size={12} />
                          </button>
                        </figure>
                      ))}
                      {pictures.length < maxFiles && (
                        <button
                          type="button"
                          className="asset-add"
                          onClick={() => input.current?.click()}
                        >
                          <Icon icon={ImageAdd01Icon} size={20} />
                          {pictures.length ? "Add more" : "Add pictures"}
                        </button>
                      )}
                      <input
                        ref={input}
                        hidden
                        multiple
                        type="file"
                        name="pictures"
                        accept=".svg,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => {
                          add([...(e.target.files ?? [])])
                          e.target.value = ""
                        }}
                      />
                    </div>
                  </div>
                  <label>
                    Description
                    <input
                      maxLength={240}
                      placeholder="How to recognize it"
                      value={draft.summary}
                      onChange={(e) => change({ summary: e.target.value })}
                    />
                  </label>
                  <label>
                    Notes for your agent
                    <textarea
                      rows={3}
                      maxLength={2000}
                      placeholder="Always on the left side. Never change the colours."
                      value={draft.notes}
                      onChange={(e) => change({ notes: e.target.value })}
                    />
                  </label>
                </>
              )}
            </div>
            {error && (
              <p role="alert" className="asset-problem">
                {error}
              </p>
            )}
            <div className="row">
              <button type="button" disabled={busy} onClick={close}>
                Cancel
              </button>
              {drawing && (
                <span className="asset-who">
                  Drawn by {agentName(agent)} in the background
                </span>
              )}
              <button className="asset-submit" disabled={busy || !ready}>
                {drawing ? "Draw it" : busy ? "Saving…" : "Save asset"}
              </button>
            </div>
          </form>
        </div>
      </div>
      {choosing && (
        <StylePicker
          title="Choose a style for this asset"
          styles={assetStyles()}
          start="looks"
          current={draft.style?.name}
          onPick={(s) => change({ style: refOf(s) })}
          close={() => choose(false)}
        />
      )}
    </WorkspacePage>
  )
}
