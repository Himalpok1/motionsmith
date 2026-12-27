import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  Cancel01Icon,
  FavouriteIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import type { Style } from "./prompt"
import {
  byName,
  groupsOf,
  kindInfo,
  kindOf,
  kinds,
  matchesStyle,
  sections,
  styleKey,
  type Kind,
} from "./style-kinds"
import { StyleFacts, StyleStage, StyleTile } from "./StyleTile"
import { neighbour } from "./tiles"
import { useFavourites, usedStyle } from "./favourites"

// Reopening the picker continues where the last choice was made.
let lastKind: Kind = "looks"
const remember = (kind: Kind) => {
  lastKind = kind
}

export function StylePicker({
  title = "Choose a style",
  styles,
  current,
  start,
  about,
  query: initial = "",
  none,
  onPick,
  onExample,
  onManage,
  close,
}: {
  title?: string
  styles: Style[]
  current?: string
  // The kind to open on, and words that explain a kind in this place.
  start?: Kind
  about?: Partial<Record<Kind, string>>
  query?: string
  // A choice of no style, for places that can do without one.
  none?: { label: string; pick: () => void }
  onPick: (style: Style) => void
  onExample?: (style: Style) => void
  onManage?: () => void
  close: () => void
}) {
  const tabs = kinds.filter((k) => styles.some((s) => kindOf(s) === k.id))
  const chosen = styles.find((s) => s.name === current)
  const [kind, setKind] = useState<Kind>(() => {
    const wanted = chosen ? kindOf(chosen) : (start ?? lastKind)
    return tabs.some((t) => t.id === wanted) ? wanted : tabs[0]?.id
  })
  const [group, setGroup] = useState("")
  const [query, search] = useState(initial)
  const [selected, select] = useState(chosen ? styleKey(chosen) : "")
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const id = useId()

  const searching = !!query.trim()
  const shelf = styles.filter((s) => kindOf(s) === kind)
  const groups = groupsOf(shelf)
  // A long catalog starts with what someone knows. Each style is shown once.
  const { favourites, recents, toggle } = useFavourites()
  const known = (keys: string[], most: number, skip: Style[] = []) =>
    group
      ? []
      : keys
          .flatMap((key) => shelf.find((s) => styleKey(s) === key) ?? [])
          .filter((s) => !skip.includes(s))
          .slice(0, most)
  const liked = known(favourites, 12)
  const recent = known(recents, 4, liked)
  const results = searching
    ? tabs
        .map((t) => ({
          group: t.label,
          items: styles
            .filter((s) => kindOf(s) === t.id && matchesStyle(s, query))
            .sort(byName(query)),
        }))
        .filter((section) => section.items.length)
    : [
        { group: "Favourites", items: liked },
        { group: "Recent", items: recent },
        ...sections(
          shelf.filter(
            (s) =>
              (!group || s.group === group) &&
              !liked.includes(s) &&
              !recent.includes(s)
          )
        ),
      ].filter((section) => section.items.length)
  const shown = results.flatMap((section) => section.items)
  const index = Math.max(
    0,
    shown.findIndex((s) => styleKey(s) === selected)
  )
  const active = shown.at(index)

  function open(next: Kind) {
    remember(next)
    setKind(next)
    setGroup("")
    search("")
    list.current?.scrollTo(0, 0)
    field.current?.focus()
  }
  // Close the dialog first. Nothing behind it can take the focus before that.
  function finish(action?: () => void) {
    dialog.current?.close()
    close()
    action?.()
  }
  const pick = (style = active) =>
    style &&
    finish(() => {
      usedStyle(styleKey(style))
      onPick(style)
    })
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
  const activeKey = active && styleKey(active)
  useLayoutEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [activeKey])

  function keys(e: React.KeyboardEvent) {
    // The page behind keeps its own shortcuts to itself.
    e.stopPropagation()
    if (e.nativeEvent.isComposing || !shown.length) return
    const target = e.target as HTMLElement
    const typing = target === field.current
    if (e.key === "Enter" && (typing || target.role === "option")) {
      e.preventDefault()
      pick()
      return
    }
    if (!typing && target.role !== "option") return
    const sideways = ["ArrowLeft", "ArrowRight"].includes(e.key)
    if (!sideways && !["ArrowUp", "ArrowDown"].includes(e.key)) return
    // Left and right move through typed words, not through the results.
    if (sideways && typing && query) return
    e.preventDefault()
    const tiles = [
      ...list.current!.querySelectorAll<HTMLElement>('[role="option"]'),
    ]
    const next = neighbour(tiles, index, e.key)
    select(styleKey(shown[next]))
    if (!typing) tiles[next].focus({ preventScroll: true })
  }
  const option = (i: number) => id + "-" + i
  return createPortal(
    <dialog
      ref={dialog}
      className="style-picker"
      aria-label={title}
      onKeyDown={keys}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) finish()
      }}
    >
      <div className="picker-head">
        <h2>{title}</h2>
        <label className="picker-search">
          <Icon icon={Search01Icon} size={17} />
          <input
            ref={field}
            role="combobox"
            aria-label="Search styles"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={id + "-list"}
            aria-activedescendant={active ? option(index) : undefined}
            placeholder="Search by name, mood or subject"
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
      {tabs.length > 1 && (
        <div className="picker-kinds" role="group" aria-label="Kinds of style">
          {tabs.map((t) => (
            <button
              type="button"
              key={t.id}
              aria-pressed={!searching && t.id === kind}
              onClick={() => open(t.id)}
            >
              {t.label}
              <small>
                {searching
                  ? styles.filter(
                      (s) => kindOf(s) === t.id && matchesStyle(s, query)
                    ).length
                  : styles.filter((s) => kindOf(s) === t.id).length}
              </small>
            </button>
          ))}
        </div>
      )}
      <div className="picker-body">
        <div className="picker-results" ref={list}>
          {!searching && (
            <div className="picker-about">
              <p>{about?.[kind] ?? kinds.find((k) => k.id === kind)?.about}</p>
              {groups.length > 1 && (
                <div role="group" aria-label="Groups" className="style-chips">
                  {["", ...groups].map((name) => (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={group === name}
                      onClick={() => {
                        setGroup(name)
                        list.current?.scrollTo(0, 0)
                      }}
                    >
                      {name || "All"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div role="listbox" id={id + "-list"} aria-label="Styles">
            {results.map((section) => (
              <div
                role="group"
                key={section.group}
                aria-label={section.group || undefined}
              >
                {section.group && !group && (
                  <h3 aria-hidden>{section.group}</h3>
                )}
                <div className="tile-grid">
                  {section.items.map((s) => {
                    const i = shown.indexOf(s)
                    return (
                      <StyleTile
                        key={styleKey(s)}
                        style={s}
                        summary={false}
                        role="option"
                        id={option(i)}
                        tabIndex={-1}
                        title={s.summary}
                        aria-selected={i === index}
                        onClick={() => select(styleKey(s))}
                        onDoubleClick={() => pick(s)}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          {!shown.length && (
            <div className="picker-empty" role="status">
              <p>Nothing matches “{query.trim()}”.</p>
              <button
                type="button"
                className="pill"
                onClick={() => {
                  search("")
                  field.current?.focus()
                }}
              >
                Clear search
              </button>
            </div>
          )}
        </div>
        {active && (
          <div className="picker-aside" role="region" aria-label="Preview">
            <StyleStage style={active} />
            <div className="picker-details">
              <small>
                {[kindInfo(active).one, active.group]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <h3>{active.displayName || active.name}</h3>
              <p>{active.summary || active.detail}</p>
              <StyleFacts style={active} />
              {active.example && onExample && (
                <blockquote>{active.example}</blockquote>
              )}
            </div>
            <div className="picker-actions">
              <button
                type="button"
                className="pill favourite"
                aria-label="Favourite"
                aria-pressed={favourites.includes(styleKey(active))}
                title="Keep this at the top of the list"
                onClick={() => {
                  // It moves to the top. Stay on it.
                  select(styleKey(active))
                  toggle(styleKey(active))
                }}
              >
                <Icon icon={FavouriteIcon} size={15} />
              </button>
              {active.example && onExample && (
                <button
                  type="button"
                  className="pill"
                  title="Fill your message with this look and something to make"
                  onClick={() => finish(() => onExample(active))}
                >
                  Try an example
                </button>
              )}
              <button
                type="button"
                className="pill primary"
                onClick={() => pick()}
              >
                Use {kindInfo(active).one.toLowerCase()}
              </button>
            </div>
          </div>
        )}
      </div>
      {(none || onManage) && (
        <div className="picker-foot">
          {none && (
            <button type="button" onClick={() => finish(none.pick)}>
              {none.label}
            </button>
          )}
          {onManage && (
            <button type="button" onClick={() => finish(onManage)}>
              Manage styles
            </button>
          )}
          <span>
            <kbd>↑ ↓ ← →</kbd> Look around <kbd>↵</kbd> Use
          </span>
        </div>
      )}
    </dialog>,
    document.body
  )
}
