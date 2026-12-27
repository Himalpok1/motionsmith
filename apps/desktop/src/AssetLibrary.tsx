import { useLayoutEffect, useRef, useState } from "react"
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowLeft02Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { SearchField } from "./SearchField"
import { StylePreview } from "./StylePreview"
import { Buddy } from "./Buddy"
import { AssetArt, AssetTile } from "./AssetArt"
import { AssetEditor } from "./AssetEditor"
import {
  agentName,
  assetKinds,
  kindName,
  matchesAsset,
  mentionOf,
  problemOf,
  refreshAssets,
  styleKeyOf,
  styleOf,
  styleTitleOf,
  useStyleAssets,
  type AssetDrawing,
  type AssetSeed,
  type StyleAsset,
} from "./assets"
import type { PreviewAgent } from "./library"
import type { Asset, Style } from "./prompt"
import { names } from "./providers"

// Pictures that can be used again: characters, props, sets and icons, each
// made for one style.
export function AssetLibrary({
  agent,
  seed,
  onUse,
  openVideo,
  close,
}: {
  agent: PreviewAgent
  seed: AssetSeed
  onUse: (a: Asset) => void
  // Undefined when the video is gone.
  openVideo: (id: string) => (() => void) | undefined
  close: () => void
}) {
  const { assets, drawings } = useStyleAssets()
  const [open, setOpen] = useState(seed.asset ?? "")
  const [filter, search] = useState("")
  const [kind, setKind] = useState("")
  const [only, limit] = useState("")
  const [editing, edit] = useState<{
    asset?: StyleAsset
    style?: Style
  } | null>(seed.create ? { style: seed.style } : null)
  const [problem, warn] = useState("")
  const pane = useRef<HTMLDivElement>(null)
  // Where the list was before an asset was opened over it.
  const place = useRef(0)

  const detail = assets.find((a) => a.id === open)
  // A new drawing has no asset yet, so it stands in the list by itself.
  const fresh = drawings.filter((d) => !d.assetId)
  const styles = new Map(
    [...assets, ...fresh].map((a) => [
      styleKeyOf(a.style),
      styleTitleOf(a.style),
    ])
  )
  const scope = styles.has(only) ? only : ""
  const inScope = (a: StyleAsset | AssetDrawing) =>
    !scope || styleKeyOf(a.style) === scope
  const present = assetKinds.filter((k) => assets.some((a) => a.kind === k.id))
  const query = filter.trim()
  const matches = assets.filter(
    (a) =>
      inScope(a) &&
      (!kind || a.kind === kind) &&
      (!query || matchesAsset(a, query))
  )
  const pending = fresh.filter(
    (d) =>
      inScope(d) &&
      (!kind || d.kind === kind) &&
      (!query || d.name.toLowerCase().includes(query.toLowerCase()))
  )
  // The style that was worked on last comes first.
  const sections = [
    ...new Set([...pending, ...matches].map((a) => styleKeyOf(a.style))),
  ].map((key) => ({
    key,
    style: [...pending, ...matches].find((a) => styleKeyOf(a.style) === key)!
      .style,
    items: matches.filter((a) => styleKeyOf(a.style) === key),
    drawings: pending.filter((d) => styleKeyOf(d.style) === key),
  }))
  const list = () => pane.current?.querySelector(".page-results")

  function inspect(asset: StyleAsset) {
    place.current = list()?.scrollTop ?? 0
    warn("")
    setOpen(asset.id)
  }
  function leave() {
    const id = open
    setOpen("")
    requestAnimationFrame(() => {
      list()?.scrollTo(0, place.current)
      list()
        ?.querySelector<HTMLElement>(`[data-asset="${CSS.escape(id)}"]`)
        ?.focus({ preventScroll: true })
    })
  }
  function reset() {
    search("")
    setKind("")
    limit("")
  }
  // Every change reaches this page through the shared list.
  async function run(action: () => Promise<unknown>) {
    warn("")
    try {
      await action()
      await refreshAssets()
      return true
    } catch (e) {
      warn(problemOf(e))
      return false
    }
  }
  const redraw = (d: AssetDrawing) =>
    run(async () => {
      await window.chop.stopDrawing(d.id)
      await window.chop.drawStyleAsset(
        {
          assetId: d.assetId,
          name: d.name,
          kind: d.kind,
          style: d.style,
          request: d.request,
          versions: d.versions,
        },
        agent
      )
    })
  const drop = (d: AssetDrawing) => run(() => window.chop.stopDrawing(d.id))

  return (
    <div
      className="style-browser asset-browser"
      ref={pane}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || editing || e.nativeEvent.isComposing) return
        if (e.defaultPrevented) return
        if (detail) leave()
        else if (filter || kind || scope) reset()
        else close()
      }}
    >
      <div className="style-heading">
        <h1>Assets</h1>
        <button
          className="new-style"
          data-command="New asset"
          onClick={() => edit({ style: detail && styleOf(detail.style) })}
        >
          <Icon icon={Add01Icon} strokeWidth={2.3} size={16} />
          New asset
        </button>
      </div>
      <div className="style-filters">
        <SearchField
          autoFocus={!detail}
          placeholder="Search assets"
          command="Search assets"
          value={filter}
          onChange={(value) => {
            setOpen("")
            search(value)
          }}
        />
        {styles.size > 1 && (
          <button
            className="style-scope"
            aria-label="Style"
            data-command="Show assets of one style"
            aria-haspopup="menu"
            onClick={async () => {
              const choice = await window.chop.menu([
                { id: "all", label: "All styles", checked: !scope },
                { label: "-" },
                ...[...styles]
                  .sort((a, b) => a[1].localeCompare(b[1]))
                  .map(([key, label]) => ({
                    id: "s:" + key,
                    label,
                    checked: key === scope,
                  })),
              ])
              if (choice === null) return
              setOpen("")
              limit(choice === "all" ? "" : choice.slice(2))
            }}
          >
            <span>{scope ? styles.get(scope) : "All styles"}</span>
            <Icon icon={ArrowDown01Icon} size={14} />
          </button>
        )}
      </div>
      <div className="page-results scroll-fade">
        {problem && (
          <p role="alert" className="asset-problem">
            {problem}
          </p>
        )}
        {detail ? (
          <AssetDetail
            key={detail.id}
            asset={detail}
            drawing={drawings.find((d) => d.assetId === detail.id)}
            agent={agent}
            back={leave}
            run={run}
            redraw={redraw}
            drop={drop}
            onUse={() => onUse(mentionOf(detail))}
            onEdit={() => edit({ asset: detail })}
            onVideo={
              detail.originVideo ? openVideo(detail.originVideo) : undefined
            }
          />
        ) : !assets.length && !fresh.length ? (
          <div className="asset-empty">
            <Buddy size={92} />
            <h2>Make it once, use it in every video</h2>
            <p>
              Pick a style and create a character, prop, background or icon for
              it. Then type @ in a message to put it in a video. Your agent also
              saves things here that it made well and can use again.
            </p>
            <button className="pill primary" onClick={() => edit({})}>
              Create your first asset
            </button>
          </div>
        ) : (
          <>
            {present.length > 1 && (
              <div
                role="group"
                aria-label="Kinds"
                className="style-chips asset-kinds"
              >
                {[{ id: "", many: "All" }, ...present].map((k) => (
                  <button
                    key={k.id}
                    aria-pressed={kind === k.id}
                    onClick={() => setKind(k.id)}
                  >
                    {k.many}
                  </button>
                ))}
              </div>
            )}
            {sections.map((section) => {
              const style = styleOf(section.style)
              const title = styleTitleOf(section.style)
              return (
                <section key={section.key} aria-label={title}>
                  <div className="asset-style">
                    {style && <StylePreview style={style} compact />}
                    <h3 className="group-name">
                      {title}
                      {section.items.length > 0 && (
                        <small>{section.items.length}</small>
                      )}
                    </h3>
                    {style && (
                      <button
                        aria-label={"New asset for " + title}
                        onClick={() => edit({ style })}
                      >
                        <Icon icon={Add01Icon} size={14} strokeWidth={2.2} />
                        Add
                      </button>
                    )}
                  </div>
                  <div className="tile-grid">
                    {section.drawings.map((d) => (
                      <DrawingCard
                        key={d.id}
                        drawing={d}
                        retry={() => redraw(d)}
                        drop={() => drop(d)}
                      />
                    ))}
                    {section.items.map((a) => (
                      <AssetTile
                        key={a.id}
                        asset={a}
                        aria-label={"Open " + a.name}
                        onClick={() => inspect(a)}
                        onContextMenu={async (e) => {
                          e.preventDefault()
                          const choice = await window.chop.menu([
                            { id: "use", label: "Use in a Video" },
                            { id: "open", label: "See Details" },
                            { id: "edit", label: "Edit Asset…" },
                          ])
                          if (choice === "use") onUse(mentionOf(a))
                          if (choice === "open") inspect(a)
                          if (choice === "edit") edit({ asset: a })
                        }}
                      />
                    ))}
                  </div>
                </section>
              )
            })}
            {!sections.length && (
              <div className="style-empty">
                <p>No matching assets</p>
                <button className="pill" onClick={reset}>
                  Clear filters
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {editing && (
        <AssetEditor
          key={editing.asset?.id ?? "new"}
          agent={agent}
          asset={editing.asset}
          style={editing.style}
          close={() => edit(null)}
          onSaved={(id) => {
            edit(null)
            void refreshAssets()
            if (id) setOpen(id)
            else {
              reset()
              setOpen("")
              list()?.scrollTo(0, 0)
            }
          }}
        />
      )}
    </div>
  )
}

function DrawingStatus({
  drawing,
  retry,
  drop,
}: {
  drawing: AssetDrawing
  retry: () => void
  drop: () => void
}) {
  const failed = drawing.status === "failed"
  return (
    <div className="drawing-status" data-status={drawing.status} role="status">
      <span>
        {failed
          ? drawing.error || "The drawing didn’t work."
          : (drawing.provider === "api"
              ? "Your model"
              : names[drawing.provider]) + " is drawing…"}
      </span>
      {failed && <button onClick={retry}>Try again</button>}
      <button onClick={drop}>{failed ? "Dismiss" : "Stop"}</button>
    </div>
  )
}
function DrawingCard(props: {
  drawing: AssetDrawing
  retry: () => void
  drop: () => void
}) {
  const { drawing } = props
  return (
    <article className="asset-tile drawing-card" aria-label={drawing.name}>
      <span className="asset-art" data-drawing={drawing.status}>
        <DrawingStatus {...props} />
      </span>
      <span className="tile-copy">
        <b>{drawing.name}</b>
        <small>{kindName(drawing.kind)}</small>
      </span>
    </article>
  )
}

function AssetDetail({
  asset,
  drawing,
  agent,
  back,
  run,
  redraw,
  drop,
  onUse,
  onEdit,
  onVideo,
}: {
  asset: StyleAsset
  drawing?: AssetDrawing
  agent: PreviewAgent
  back: () => void
  run: (action: () => Promise<unknown>) => Promise<boolean>
  redraw: (d: AssetDrawing) => void
  drop: (d: AssetDrawing) => void
  onUse: () => void
  onEdit: () => void
  onVideo?: () => void
}) {
  const [shown, show] = useState("")
  const [changing, change] = useState(false)
  const [request, setRequest] = useState("")
  const [trashing, confirmTrash] = useState(false)
  const [busy, working] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest(".page-results")?.scrollTo(0, 0)
  }, [])
  const file = asset.files.find((f) => f.id === shown) ?? asset.files[0]
  const active = drawing?.status === "drawing"
  async function act(action: () => Promise<unknown>) {
    working(true)
    const done = await run(action)
    working(false)
    return done
  }
  return (
    <div
      className="style-detail asset-detail"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !(changing || trashing)) return
        e.preventDefault()
        change(false)
        confirmTrash(false)
      }}
    >
      <button className="detail-back" onClick={back}>
        <Icon icon={ArrowLeft02Icon} size={16} strokeWidth={2} />
        Assets
      </button>
      <div className="detail-main">
        <div className="detail-side">
          <AssetArt asset={asset} media={file.media} />
          {asset.files.length > 1 && (
            <div className="asset-versions" role="group" aria-label="Versions">
              {asset.files.map((f) => (
                <button
                  key={f.id}
                  aria-pressed={f === file}
                  onClick={() => show(f.id)}
                >
                  <AssetArt asset={asset} media={f.media} />
                  <span>{f.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="detail-copy">
          <small>
            {kindName(asset.kind)} · {styleTitleOf(asset.style)}
          </small>
          <h2 ref={heading} tabIndex={-1}>
            {asset.name}
          </h2>
          {asset.summary && <p>{asset.summary}</p>}
          <div className="detail-actions">
            <button className="pill primary" onClick={onUse}>
              Use in a video
            </button>
            <button
              className="pill"
              disabled={active || busy}
              aria-expanded={changing}
              onClick={() => change(!changing)}
            >
              Change it
            </button>
            <button className="pill" disabled={active || busy} onClick={onEdit}>
              Edit
            </button>
          </div>
          {drawing && (
            <DrawingStatus
              drawing={drawing}
              retry={() => redraw(drawing)}
              drop={() => drop(drawing)}
            />
          )}
          {changing && !active && (
            <form
              className="asset-change"
              onSubmit={async (e) => {
                e.preventDefault()
                if (!request.trim()) return
                const done = await act(async () => {
                  if (drawing) await window.chop.stopDrawing(drawing.id)
                  await window.chop.drawStyleAsset(
                    {
                      assetId: asset.id,
                      name: asset.name,
                      kind: asset.kind,
                      style: asset.style,
                      request,
                    },
                    agent
                  )
                })
                if (!done) return
                change(false)
                setRequest("")
              }}
            >
              <textarea
                autoFocus
                rows={3}
                aria-label="What should change?"
                placeholder="Give it a blue scarf, and add a version that waves"
                value={request}
                onChange={(e) => setRequest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.metaKey && e.key === "Enter")
                    e.currentTarget.form!.requestSubmit()
                }}
              />
              <div>
                <span>Drawn again by {agentName(agent)}. You can go back.</span>
                <button
                  className="pill primary"
                  disabled={busy || !request.trim()}
                >
                  Redraw
                </button>
              </div>
            </form>
          )}
          <dl className="style-facts">
            <div>
              <dt>Made by</dt>
              <dd>
                {asset.by === "user"
                  ? "You added the pictures"
                  : asset.by === "drawn"
                    ? "Drawn from your description"
                    : "Your agent saved it from "}
                {asset.by === "agent" &&
                  (onVideo ? (
                    <button className="asset-link" onClick={onVideo}>
                      {asset.originTitle || "a video"}
                    </button>
                  ) : (
                    asset.originTitle || "a video"
                  ))}
              </dd>
            </div>
            {asset.request && (
              <div>
                <dt>Your description</dt>
                <dd>{asset.request}</dd>
              </div>
            )}
            {asset.notes && (
              <div>
                <dt>Notes for your agent</dt>
                <dd>{asset.notes}</dd>
              </div>
            )}
          </dl>
          <div className="asset-more">
            {trashing ? (
              <>
                <span>Move to Trash?</span>
                <button autoFocus onClick={() => confirmTrash(false)}>
                  Cancel
                </button>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={async () => {
                    if (await act(() => window.chop.removeStyleAsset(asset.id)))
                      back()
                  }}
                >
                  Move to Trash
                </button>
              </>
            ) : (
              <>
                {asset.previous && (
                  <button
                    disabled={active || busy}
                    title="Swap with the version before this one"
                    onClick={() =>
                      act(() => window.chop.restoreStyleAsset(asset.id))
                    }
                  >
                    Go back a version
                  </button>
                )}
                <button
                  onClick={() =>
                    run(() => window.chop.showStyleAsset(asset.id))
                  }
                >
                  Show in Finder
                </button>
                <button
                  disabled={active || busy}
                  onClick={() => confirmTrash(true)}
                >
                  Delete
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      <span className="detail-handle">
        Type <b>@{asset.name}</b> in a message to use it anywhere.
      </span>
    </div>
  )
}
