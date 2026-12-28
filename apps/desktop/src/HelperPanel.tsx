import { useState, type ReactNode } from "react"
import Markdown, { type Components } from "react-markdown"
import {
  Alert02Icon,
  ArrowUp02Icon,
  CleanIcon,
  CheckmarkCircle02Icon,
  StopIcon,
  Wrench01Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { Buddy } from "./Buddy"
import { WebLink } from "./WebLink"
import { Confirm } from "./StoragePanel"
import { reason, type Finding, type HelperState } from "./figures"
import type { Provider } from "./library"

const levels = {
  broken: { name: "Broken", icon: Alert02Icon },
  fix: { name: "Worth fixing", icon: Wrench01Icon },
  unneeded: { name: "Not needed", icon: CleanIcon },
}
const looked = [
  ["videos", "video"],
  ["styles", "style"],
  ["assets", "asset"],
  ["formats", "format"],
  ["looks", "look"],
  ["shots", "shot"],
  ["effects", "effect"],
] as const
const types: Record<string, string> = {
  video: "Video",
  style: "Style",
  asset: "Asset",
  storage: "Storage",
  builtin: "Built in",
  app: "App",
}
const ideas = [
  "Which styles are too similar?",
  "What can I safely delete?",
  "Which video cost the most?",
]
const doneNames: Record<string, string> = {
  clear: "Cleared",
  changeStyle: "Changed",
}

const parts: Components = {
  a: ({ href = "", children }) => <WebLink href={href}>{children}</WebLink>,
  img: () => null,
}

function Actions({
  finding,
  busy,
  act,
  open,
}: {
  finding: Finding
  busy: boolean
  act: (finding: Finding) => void
  open: (finding: Finding) => void
}) {
  const type = finding.action?.type
  if (!type) return null
  if (type.startsWith("open"))
    return (
      <button type="button" className="pill" onClick={() => open(finding)}>
        {
          {
            openVideo: "Open video",
            openStyle: "Open style",
            openStorage: "Open Storage",
          }[type]
        }
      </button>
    )
  if (type === "changeStyle")
    return (
      <button
        type="button"
        className="audio-play"
        disabled={busy}
        onClick={() => act(finding)}
      >
        Apply fix
      </button>
    )
  return (
    <>
      {finding.folder && (
        <button
          type="button"
          className="audio-quiet"
          onClick={() =>
            void window.chop.dashboard("reveal", "strays", finding.about.id)
          }
        >
          Show in Finder
        </button>
      )}
      <Confirm
        className="pill"
        label={(type === "clear" ? "Clear " : "Trash ") + finding.about.name}
        question={type === "clear" ? "Delete these files?" : "Move to Trash?"}
        yes={type === "clear" ? "Clear" : "Move"}
        disabled={busy}
        act={() => act(finding)}
      >
        {type === "clear" ? "Clear" : "Move to Trash"}
      </Confirm>
    </>
  )
}

export function HelperPanel({
  state,
  agent,
  picker,
  warn,
  before,
  after,
  open,
}: {
  state: HelperState
  agent: { provider: Provider; model: string; effort: string }
  picker: ReactNode
  warn: (text: string) => void
  // Says why something can't go right now.
  before: (action: NonNullable<Finding["action"]>) => string | undefined
  after: (action: { type: string; id?: string }) => Promise<void>
  open: (finding: Finding) => void
}) {
  const [text, write] = useState("")
  const [busy, working] = useState(false)
  const run = (action: () => Promise<unknown>) =>
    void action().catch((e) => warn(reason(e)))
  function act(finding: Finding) {
    const problem = before(finding.action!)
    if (problem) return warn(problem)
    warn("")
    working(true)
    run(async () => {
      try {
        await window.chop.helper("act", finding.key)
        await after(finding.action!)
      } finally {
        working(false)
      }
    })
  }
  function send(message: string) {
    if (!message.trim() || state.running) return
    warn("")
    run(async () => {
      await window.chop.helper("send", agent, message)
      write("")
    })
  }
  const total = state.findings.length
  const broken = state.findings.filter((f) => f.level === "broken").length
  const seen = looked
    .filter(([key]) => state.looked?.[key])
    .map(([key, one]) => {
      const n = state.looked![key]
      return `${n} ${one}${n === 1 ? "" : "s"}`
    })
  return (
    <>
      <section className="dash-card helper-card" aria-label="How things are">
        <Buddy
          size={72}
          mood={
            state.running || state.looking
              ? "working"
              : !state.looked
                ? "asleep"
                : total
                  ? "asking"
                  : "party"
          }
        />
        <div>
          <h2>
            {!state.looked
              ? "Looking around…"
              : !total
                ? "Everything looks good"
                : broken
                  ? `${broken} ${broken === 1 ? "thing is" : "things are"} broken`
                  : `${total} ${total === 1 ? "thing" : "things"} to look at`}
          </h2>
          {!!seen.length && (
            <p>
              Checked {seen.slice(0, -1).join(", ")} and {seen.at(-1)}, and all
              folders.
            </p>
          )}
          <div className="helper-run">
            {state.running ? (
              <button
                type="button"
                className="audio-play"
                onClick={() => run(() => window.chop.helper("stop"))}
              >
                <Icon icon={StopIcon} size={15} /> Stop
              </button>
            ) : (
              <button
                type="button"
                className="audio-play"
                onClick={() => {
                  warn("")
                  run(() => window.chop.helper("check", agent))
                }}
              >
                Check everything
              </button>
            )}
            {picker}
          </div>
          <small>
            The basic check is free and runs by itself. <b>Check everything</b>{" "}
            lets your agent read your styles and look deeper. It only reads. You
            decide about every change.
          </small>
        </div>
      </section>

      {(!!total || state.hidden > 0) && (
        <section aria-label="Findings">
          <h2 className="section-name">What I found</h2>
          <ul className="audio-list helper-findings">
            {state.findings.map((f) => (
              <li key={f.key} className="audio-row" data-level={f.level}>
                <span className="helper-level">
                  <Icon icon={levels[f.level].icon} size={17} />
                </span>
                <div>
                  <small>
                    {levels[f.level].name} · {types[f.about.type] ?? "App"} ·{" "}
                    {f.about.name}
                  </small>
                  <b>{f.title}</b>
                  <p>{f.detail}</p>
                  {f.action?.changes && (
                    <details className="helper-changes">
                      <summary>Show the change</summary>
                      {f.action.changes.map((c, i) => (
                        <div key={i}>
                          <del>{c.old}</del>
                          {c.new && <ins>{c.new}</ins>}
                        </div>
                      ))}
                    </details>
                  )}
                  <div className="helper-actions">
                    <Actions finding={f} busy={busy} act={act} open={open} />
                    <button
                      type="button"
                      className="audio-quiet"
                      aria-label={"Ignore: " + f.title + ", " + f.about.name}
                      onClick={() =>
                        run(() => window.chop.helper("dismiss", f.key))
                      }
                    >
                      Ignore
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {state.hidden > 0 && (
            <button
              type="button"
              className="audio-quiet"
              onClick={() => run(() => window.chop.helper("showHidden"))}
            >
              Show {state.hidden} ignored
            </button>
          )}
        </section>
      )}

      {!!state.done.length && (
        <section aria-label="Done">
          <h2 className="section-name">Done</h2>
          <ul className="helper-done">
            {state.done.slice(0, 5).map((d) => (
              <li key={d.id}>
                <Icon icon={CheckmarkCircle02Icon} size={16} />
                <span>
                  {doneNames[d.type] ?? "Moved to the Trash"}: {d.about.name}
                </span>
                {d.undo && (
                  <button
                    type="button"
                    className="audio-quiet"
                    aria-label={"Undo the change to " + d.about.name}
                    onClick={() =>
                      run(async () => {
                        await window.chop.helper("undo", d.id)
                        await after({ type: d.type, id: d.about.id })
                      })
                    }
                  >
                    Undo
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Ask the helper">
        <div className="helper-ask">
          <h2 className="section-name">Ask the helper</h2>
          {!!state.messages.length && !state.running && (
            <button
              type="button"
              className="audio-quiet"
              onClick={() => run(() => window.chop.helper("reset"))}
            >
              Clear chat
            </button>
          )}
        </div>
        {(!!state.messages.length || state.running) && (
          <div className="helper-log" role="log" aria-label="Conversation">
            {state.messages.map((m, i) =>
              m.role === "user" ? (
                <div className="chat-said" key={i}>
                  <p>{m.text}</p>
                </div>
              ) : (
                <article className="chat-reply reply" key={i}>
                  <Markdown skipHtml components={parts}>
                    {m.text}
                  </Markdown>
                </article>
              )
            )}
            {state.running && (
              <article className="chat-reply reply">
                {state.text && (
                  <Markdown skipHtml components={parts}>
                    {state.text}
                  </Markdown>
                )}
                <div className="chat-working" role="status">
                  <Buddy mood="working" size={30} />
                  {state.activity || "Working"}…
                </div>
              </article>
            )}
          </div>
        )}
        {state.problem && !state.running && (
          <div className="chat-problem" role="alert">
            <span>{state.problem}</span>
            {state.messages.at(-1)?.role === "user" && (
              <button
                type="button"
                onClick={() => run(() => window.chop.helper("retry", agent))}
              >
                Try again
              </button>
            )}
          </div>
        )}
        {!state.running && (
          <div className="chat-ideas" role="group" aria-label="Questions">
            {(state.replies.length ? state.replies : ideas).map((idea) => (
              <button type="button" key={idea} onClick={() => send(idea)}>
                {idea}
              </button>
            ))}
          </div>
        )}
        <form
          className="chat-composer helper-composer"
          onSubmit={(e) => {
            e.preventDefault()
            send(text)
          }}
        >
          <textarea
            aria-label="Message to the helper"
            rows={1}
            maxLength={8000}
            placeholder="Ask about your videos, styles, space or costs"
            value={text}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing)
                return
              e.preventDefault()
              send(text)
            }}
          />
          <button
            className="helper-send"
            aria-label="Send"
            disabled={!text.trim() || state.running}
          >
            <Icon icon={ArrowUp02Icon} size={18} strokeWidth={2.2} />
          </button>
        </form>
      </section>
    </>
  )
}
