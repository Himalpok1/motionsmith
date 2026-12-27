import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  Cancel01Icon,
  CubeIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { AssetArt, AssetTile } from "./AssetArt"
import {
  assetKinds,
  kindName,
  matchesAsset,
  styleKeyOf,
  styleTitleOf,
  useStyleAssets,
  type StyleAsset,
} from "./assets"
import { neighbour } from "./tiles"

// Assets of the styles that a message names come first.
export function AssetPicker({
  preferred,
  onPick,
  onCreate,
  onManage,
  close,
}: {
  preferred: { id?: string; name: string }[]
  onPick: (asset: StyleAsset) => void
  onCreate: () => void
  onManage: () => void
  close: () => void
}) {
  const { assets } = useStyleAssets()
  const [query, search] = useState("")
  const [kind, setKind] = useState("")
  const [selected, select] = useState("")
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const id = useId()
  const wanted = preferred.map(styleKeyOf)
  const present = assetKinds.filter((k) => assets.some((a) => a.kind === k.id))
  const matches = assets.filter(
    (a) =>
      (!kind || a.kind === kind) &&
      (!query.trim() || matchesAsset(a, query.trim()))
  )
  const keys = [...new Set(matches.map((a) => styleKeyOf(a.style)))].sort(
    (a, b) => Number(wanted.includes(b)) - Number(wanted.includes(a))
  )
  const sections = keys.map((key) => ({
    key,
    items: matches.filter((a) => styleKeyOf(a.style) === key),
  }))
  const shown = sections.flatMap((s) => s.items)
  const index = Math.max(
    0,
    shown.findIndex((a) => a.id === selected)
  )
  const active = shown.at(index)

  // Close the dialog first. Nothing behind it can take the focus before that.
  function finish(action?: () => void) {
    dialog.current?.close()
    close()
    action?.()
  }
  const pick = (asset = active) => asset && finish(() => onPick(asset))
  const cancel = useEffectEvent(() => finish())
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    field.current?.focus()
    const escape = (e: Event) => {
      e.preventDefault()
      cancel()
    }
    element.addEventListener("cancel", escape)
    return () => {
      element.removeEventListener("cancel", escape)
      element.close()
    }
  }, [])
  useLayoutEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [active?.id])
  function keysDown(e: React.KeyboardEvent) {
    // The page behind keeps its own shortcuts to itself.
    e.stopPropagation()
    if (e.nativeEvent.isComposing || !shown.length) return
    const target = e.target as HTMLElement
    const typing = target === field.current
    if (!typing && target.role !== "option") return
    if (e.key === "Enter") {
      e.preventDefault()
      return pick()
    }
    const sideways = ["ArrowLeft", "ArrowRight"].includes(e.key)
    if (!sideways && !["ArrowUp", "ArrowDown"].includes(e.key)) return
    // Left and right move through typed words, not through the results.
    if (sideways && typing && query) return
    e.preventDefault()
    const tiles = [
      ...list.current!.querySelectorAll<HTMLElement>('[role="option"]'),
    ]
    select(shown[neighbour(tiles, index, e.key)].id)
    if (!typing) field.current?.focus()
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="style-picker asset-picker"
      aria-label="Choose an asset"
      onKeyDown={keysDown}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) finish()
      }}
    >
      <div className="picker-head">
        <h2>Choose an asset</h2>
        <label className="picker-search">
          <Icon icon={Search01Icon} size={17} />
          <input
            ref={field}
            role="combobox"
            aria-label="Search assets"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={id + "-list"}
            aria-activedescendant={active ? id + "-" + index : undefined}
            placeholder="Search by name, style or kind"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              select("")
              list.current?.scrollTo(0, 0)
            }}
          />
        </label>
        <button
          type="button"
          className="picker-close"
          aria-label="Close"
          title="Close (Esc)"
          onClick={() => finish()}
        >
          <Icon icon={Cancel01Icon} size={16} strokeWidth={2} />
        </button>
      </div>
      <div className={"picker-body" + (active ? "" : " alone")}>
        <div className="picker-results" ref={list}>
          {present.length > 1 && (
            <div role="group" aria-label="Kinds" className="style-chips">
              {[{ id: "", many: "All" }, ...present].map((k) => (
                <button
                  type="button"
                  key={k.id}
                  aria-pressed={kind === k.id}
                  onClick={() => {
                    setKind(k.id)
                    list.current?.scrollTo(0, 0)
                  }}
                >
                  {k.many}
                </button>
              ))}
            </div>
          )}
          <div role="listbox" id={id + "-list"} aria-label="Assets">
            {sections.map(({ key, items }) => (
              <div
                role="group"
                key={key}
                aria-label={styleTitleOf(items[0].style)}
              >
                <h3 aria-hidden>{styleTitleOf(items[0].style)}</h3>
                <div className="tile-grid">
                  {items.map((a) => {
                    const i = shown.indexOf(a)
                    return (
                      <AssetTile
                        key={a.id}
                        asset={a}
                        role="option"
                        id={id + "-" + i}
                        tabIndex={-1}
                        aria-selected={i === index}
                        onClick={() => select(a.id)}
                        onDoubleClick={() => pick(a)}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          {!assets.length ? (
            <div className="picker-empty">
              <Icon icon={CubeIcon} size={30} />
              <p>
                Make a character, prop or background once, then use it in every
                video.
              </p>
              <button
                type="button"
                className="pill primary"
                onClick={() => finish(onCreate)}
              >
                Create an asset
              </button>
            </div>
          ) : (
            !shown.length && (
              <div className="picker-empty" role="status">
                <p>No assets match.</p>
                <button
                  type="button"
                  className="pill"
                  onClick={() => {
                    search("")
                    setKind("")
                    field.current?.focus()
                  }}
                >
                  Clear search
                </button>
              </div>
            )
          )}
        </div>
        {active && (
          <div className="picker-aside" role="region" aria-label="Preview">
            <AssetArt asset={active} />
            <div className="picker-details">
              <small>
                {kindName(active.kind)} · {styleTitleOf(active.style)}
              </small>
              <h3>{active.name}</h3>
              <p>{active.summary}</p>
              {active.files.length > 1 && (
                <div className="asset-versions">
                  {active.files.map((f) => (
                    <figure key={f.id}>
                      <AssetArt asset={active} media={f.media} />
                      <figcaption>{f.name}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </div>
            <div className="picker-actions">
              <button
                type="button"
                className="pill primary"
                onClick={() => pick()}
              >
                Use asset
              </button>
            </div>
          </div>
        )}
      </div>
      {assets.length > 0 && (
        <div className="picker-foot">
          <button type="button" onClick={() => finish(onCreate)}>
            New asset
          </button>
          <button type="button" onClick={() => finish(onManage)}>
            Manage assets
          </button>
          <span>
            <kbd>↑ ↓ ← →</kbd> Look around <kbd>↵</kbd> Use
          </span>
        </div>
      )}
    </dialog>,
    document.body
  )
}
