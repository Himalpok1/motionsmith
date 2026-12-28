import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Buddy } from "./Buddy"
import { HelperPanel } from "./HelperPanel"
import { StoragePanel } from "./StoragePanel"
import { UsagePanel } from "./UsagePanel"
import {
  reason,
  type Finding,
  type HelperState,
  type StorageOverview,
  type UsageReport,
} from "./figures"
import type { Provider } from "./library"
import "./audio.css"
import "./style-chat.css"
import "./dashboard.css"

const tabs = [
  ["usage", "Usage"],
  ["storage", "Storage"],
  ["helper", "Helper"],
] as const
type Tab = (typeof tabs)[number][0]
const saved = "chop.dashboard.tab"

export function Dashboard({
  agent,
  picker,
  close,
  openVideo,
  openStyle,
  openStyles,
  openAssets,
  blocked,
  removed,
  stylesChanged,
}: {
  agent: { provider: Provider; model: string; effort: string }
  picker: ReactNode
  close: () => void
  openVideo: (id: string) => void
  openStyle: (id: string) => void
  openStyles: () => void
  openAssets: () => void
  blocked: (id: string) => string | undefined
  removed: (id: string) => void
  stylesChanged: () => Promise<void>
}) {
  const [tab, setTab] = useState<Tab>(() => {
    const last = localStorage.getItem(saved)
    return tabs.some(([id]) => id === last) ? (last as Tab) : "usage"
  })
  const [usage, setUsage] = useState<UsageReport>()
  const [space, setSpace] = useState<StorageOverview>()
  const [helper, setHelper] = useState<HelperState>()
  const [problem, warn] = useState("")
  const pane = useRef<HTMLDivElement>(null)

  const measure = useCallback(
    () => window.chop.dashboard("storage").then(setSpace),
    []
  )
  useEffect(() => {
    let live = true
    const failed = (e: unknown) => live && warn(reason(e))
    const stop = window.chop.onHelper((state) => live && setHelper(state))
    void window.chop
      .helper("view")
      .then((state) => {
        if (!live) return
        setHelper((now) => now ?? state)
        // Free and quick, so the tab can say how many things need a look.
        if (!state.running) return window.chop.helper("look")
      }, failed)
      .catch(failed)
    return () => {
      live = false
      stop()
    }
  }, [])
  // Numbers go on changing while agents work, so read them on each visit.
  useEffect(() => {
    let live = true
    const failed = (e: unknown) => live && warn(reason(e))
    if (tab === "storage") {
      void window.chop
        .dashboard("storage")
        .then((s) => live && setSpace(s), failed)
      return () => {
        live = false
      }
    }
    if (tab !== "usage") return
    const read = () =>
      void window.chop
        .dashboard("usage")
        .then((r) => live && setUsage(r), failed)
    read()
    const timer = setInterval(read, 30000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [tab])
  function show(next: Tab) {
    localStorage.setItem(saved, next)
    warn("")
    setTab(next)
    pane.current?.querySelector(".page-results")?.scrollTo(0, 0)
  }
  function open({ about, action }: Finding) {
    if (action?.type === "openStorage") show("storage")
    else if (about.type === "video") openVideo(about.id!)
    else if (about.type === "style") openStyle(about.id!)
  }
  const attention = helper?.findings.length ?? 0
  const waiting = (text: string) => (
    <div className="dash-empty" role="status">
      <Buddy size={64} mood="working" />
      <p>{text}</p>
    </div>
  )
  return (
    <div
      className="style-browser audio-browser dashboard"
      ref={pane}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return
        if (!e.defaultPrevented) close()
      }}
    >
      <div className="style-heading">
        <h1>Dashboard</h1>
        <div className="dash-switch dash-tabs" role="group" aria-label="Show">
          {tabs.map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => show(id)}
            >
              {name}
              {id === "helper" && attention > 0 && (
                <i aria-label={`${attention} findings`}>{attention}</i>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="page-results scroll-fade" data-tab={tab}>
        {problem && (
          <p role="alert" className="audio-problem">
            {problem}
          </p>
        )}
        {tab === "usage" &&
          (usage ? (
            <UsagePanel report={usage} openVideo={openVideo} />
          ) : (
            !problem && waiting("Counting tokens…")
          ))}
        {tab === "storage" &&
          (space ? (
            <StoragePanel
              space={space}
              refresh={measure}
              warn={warn}
              openVideo={openVideo}
              openStyles={openStyles}
              openAssets={openAssets}
              trashVideo={async (id) => {
                const reason = blocked(id)
                if (reason) throw Error(reason)
                await window.chop.trashVideo(id)
                removed(id)
              }}
            />
          ) : (
            !problem && waiting("Measuring folders…")
          ))}
        {tab === "helper" &&
          (helper ? (
            <HelperPanel
              state={helper}
              agent={agent}
              picker={picker}
              warn={warn}
              open={open}
              before={(action) =>
                action.type === "trashVideo" ? blocked(action.id!) : undefined
              }
              after={async ({ type, id }) => {
                if (type === "trashVideo") removed(id!)
                if (/Style$/.test(type)) await stylesChanged()
              }}
            />
          ) : (
            waiting("Looking around…")
          ))}
      </div>
    </div>
  )
}
