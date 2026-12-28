import { useState, type ReactNode } from "react"
import {
  ArrowDown01Icon,
  CleanIcon,
  Folder02Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import {
  bytes,
  reason,
  type StorageItem,
  type StorageOverview,
} from "./figures"

const sections = [
  ["work", "Your work"],
  ["models", "Voice and speech models"],
  ["temporary", "Temporary files"],
  ["app", "The app"],
] as const
const safeties = {
  safe: "Safe to clear",
  again: "Can be downloaded again",
  yours: "Yours to decide",
  keep: "Keep",
}

// Asks once more in the same place before anything goes.
export function Confirm({
  label,
  question,
  yes,
  className = "audio-quiet",
  disabled,
  act,
  children,
}: {
  label: string
  question: string
  yes: string
  className?: string
  disabled?: boolean
  act: () => void
  children?: ReactNode
}) {
  const [asking, ask] = useState(false)
  if (!asking)
    return (
      <button
        type="button"
        className={className}
        aria-label={label}
        disabled={disabled}
        onClick={() => ask(true)}
      >
        {children ?? label}
      </button>
    )
  return (
    <span className="dash-confirm" role="group" aria-label={question}>
      {question}
      <button
        type="button"
        className="audio-quiet"
        autoFocus
        onClick={() => ask(false)}
      >
        Cancel
      </button>
      <button
        type="button"
        className="audio-quiet danger"
        onClick={() => {
          ask(false)
          act()
        }}
      >
        {yes}
      </button>
    </span>
  )
}

const least = 8
export function StoragePanel({
  space,
  refresh,
  warn,
  trashVideo,
  openVideo,
  openStyles,
  openAssets,
}: {
  space: StorageOverview
  refresh: () => Promise<unknown>
  warn: (text: string) => void
  trashVideo: (id: string) => Promise<void>
  openVideo: (id: string) => void
  openStyles: () => void
  openAssets: () => void
}) {
  const [open, expand] = useState<string>()
  const [all, showAll] = useState(false)
  const [busy, working] = useState("")
  const [freed, setFreed] = useState("")
  async function run(key: string, action: () => Promise<unknown>) {
    if (busy) return
    working(key)
    warn("")
    setFreed("")
    try {
      const result = await action()
      if (typeof result === "number")
        setFreed(bytes(result) + " is free again.")
      await refresh()
    } catch (e) {
      warn(reason(e))
    } finally {
      working("")
    }
  }
  const reveal = (id: string, item?: string) =>
    void window.chop.dashboard("reveal", id, item).catch((e) => warn(reason(e)))
  const sizes = sections.map(([id]) =>
    space.items.filter((i) => i.section === id).reduce((n, i) => n + i.size, 0)
  )
  const sum = sizes.reduce((a, b) => a + b, 0) || 1
  const elsewhere = {
    settings: ["Manage", () => window.chop.openSettings()],
    styles: ["Open Styles", openStyles],
    assets: ["Open Assets", openAssets],
  } as const

  function row(item: StorageItem) {
    const listed = item.items ?? []
    const expanded = open === item.id
    const shown = all ? listed : listed.slice(0, least)
    const other = item.open && elsewhere[item.open]
    return (
      <li key={item.id}>
        <div className="audio-row">
          <div>
            <b>{item.name}</b>{" "}
            <span className="dash-safety" data-safety={item.safety}>
              {safeties[item.safety]}
            </span>
            <p>{item.about}</p>
            {item.safety !== "keep" && item.frees < item.size * 0.85 && (
              <small>
                {item.frees > 1e6 || item.id === "videos"
                  ? `Shares space with other copies. Deleting all of it frees ${bytes(item.frees)}.`
                  : "Shared with your videos, so it takes almost no extra space."}
              </small>
            )}
          </div>
          <div className="audio-actions">
            <strong>{bytes(item.size)}</strong>
            {item.clear && item.frees > 0 && (
              <Confirm
                className="pill"
                label={item.clear + " " + item.name.toLowerCase()}
                question={
                  item.safety === "safe"
                    ? "Delete these files?"
                    : `Remove ${bytes(item.size)}?`
                }
                yes={item.clear}
                disabled={!!busy}
                act={() =>
                  void run(item.id, () =>
                    window.chop.dashboard("clear", item.id)
                  )
                }
              >
                {busy === item.id ? "Clearing…" : item.clear}
              </Confirm>
            )}
            {other && (
              <button type="button" className="audio-quiet" onClick={other[1]}>
                {other[0]}
              </button>
            )}
            <button
              type="button"
              className="dash-icon"
              title="Show in Finder"
              aria-label={"Show " + item.name + " in Finder"}
              onClick={() => reveal(item.id)}
            >
              <Icon icon={Folder02Icon} size={17} />
            </button>
            {!!listed.length && (
              <button
                type="button"
                className="dash-icon dash-more"
                aria-label={(expanded ? "Hide " : "List ") + item.name}
                aria-expanded={expanded}
                onClick={() => {
                  expand(expanded ? undefined : item.id)
                  showAll(false)
                }}
              >
                <Icon icon={ArrowDown01Icon} size={17} />
              </button>
            )}
          </div>
        </div>
        {expanded && (
          <ul className="dash-items">
            {shown.map((one) => (
              <li key={one.id}>
                {item.id === "videos" ? (
                  <button
                    type="button"
                    className="dash-name"
                    onClick={() => openVideo(one.id)}
                  >
                    {one.name}
                  </button>
                ) : (
                  <span className="dash-name">{one.name}</span>
                )}
                <small>
                  {bytes(one.size)}
                  {one.frees < one.size * 0.85 &&
                    ` · deleting frees ${bytes(one.frees)}`}
                </small>
                {(item.id === "videos" || item.id === "strays") && (
                  <button
                    type="button"
                    className="dash-icon"
                    title="Show in Finder"
                    aria-label={"Show " + one.name + " in Finder"}
                    onClick={() => reveal(item.id, one.id)}
                  >
                    <Icon icon={Folder02Icon} size={16} />
                  </button>
                )}
                <Confirm
                  label={
                    item.id === "voices"
                      ? "Remove " + one.name
                      : "Move " + one.name + " to the Trash"
                  }
                  question={
                    item.id === "voices"
                      ? "Remove this voice?"
                      : "Move to Trash?"
                  }
                  yes={item.id === "voices" ? "Remove" : "Move"}
                  disabled={!!busy}
                  act={() =>
                    void run(one.id, () =>
                      item.id === "videos"
                        ? trashVideo(one.id)
                        : window.chop.dashboard(
                            item.id === "voices" ? "removeVoice" : "trashStray",
                            one.id
                          )
                    )
                  }
                >
                  {item.id === "voices" ? "Remove" : "Trash"}
                </Confirm>
              </li>
            ))}
            {listed.length > shown.length && (
              <li>
                <button
                  type="button"
                  className="audio-quiet"
                  onClick={() => showAll(true)}
                >
                  Show all {listed.length}
                </button>
              </li>
            )}
          </ul>
        )}
      </li>
    )
  }

  return (
    <>
      <section className="dash-card" aria-label="All together">
        <div className="space-head">
          <div>
            <b className="dash-big">{bytes(space.size)}</b>
            <span>
              used by Cast Rapid
              {space.disk && ` · ${bytes(space.disk.free)} free on this Mac`}
            </span>
          </div>
          {space.safe > 1e6 ? (
            <Confirm
              className="audio-play"
              label={`Clear ${bytes(space.safe)}`}
              question={`Delete ${bytes(space.safe)} of temporary files? Your work stays.`}
              yes="Delete"
              disabled={!!busy}
              act={() =>
                void run("all", () => window.chop.dashboard("clearAll"))
              }
            >
              <Icon icon={CleanIcon} size={16} />
              {busy === "all" ? "Clearing…" : `Clear ${bytes(space.safe)}`}
            </Confirm>
          ) : (
            <span className="dash-clean">Nothing to clean up</span>
          )}
        </div>
        <div className="space-bar" aria-hidden="true">
          {sections.map(([id], i) =>
            sizes[i] > 0 ? (
              <i
                key={id}
                data-section={id}
                title={bytes(sizes[i])}
                style={{ flexGrow: Math.max(sizes[i] / sum, 0.004) }}
              />
            ) : null
          )}
        </div>
        <ul className="space-legend">
          {sections.map(([id, name], i) => (
            <li key={id}>
              <i data-section={id} />
              {name} <b>{bytes(sizes[i])}</b>
            </li>
          ))}
        </ul>
      </section>
      {freed && (
        <p className="dash-done" role="status">
          {freed}
        </p>
      )}
      {sections.map(([id, name]) => {
        const items = space.items.filter((i) => i.section === id)
        return (
          !!items.length && (
            <section key={id} aria-label={name}>
              <h2 className="section-name">{name}</h2>
              <ul className="audio-list">{items.map(row)}</ul>
            </section>
          )
        )
      })}
      <p className="dash-note">
        Videos, styles and folders go to the Trash, so you can put them back.
        Their space is free once you empty it.
      </p>
    </>
  )
}
