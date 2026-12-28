import { memo, useState, useEffect, type ReactNode } from "react"
import { Icon } from "./Icon"
import { AgentControls } from "./AgentControls"
import {
  ArrowDown01Icon,
  Tick02Icon,
  ArrowUpRight01Icon,
  AlertCircleIcon,
  HierarchyIcon,
  StopCircleIcon,
  ArrowTurnBackwardIcon,
} from "@hugeicons/core-free-icons"
import "./activity.css"
import Markdown from "react-markdown"
import { WebLink } from "./WebLink"
import { SneakPeek } from "./SneakPeek"
import { remarkTables } from "./tables"
import { modelName } from "./modelChoices"
import type { MenuItem, PlanLimit, Progress, Provider } from "./library"
import { names, providers } from "./providers"
export type Reasoning = {
  defaultModel: string
  defaultEffort: string
  automatic: string
  effort: string
  options: string[]
  pick: (v: string) => void
}
function effortLabel(v: string) {
  return v === "xhigh" ? "Extra high" : v[0].toUpperCase() + v.slice(1)
}
function effortDefault(value: Reasoning) {
  return value.defaultEffort
    ? "Default · " + effortLabel(value.defaultEffort)
    : value.automatic
}
export function ProviderPicker({
  provider,
  choose,
  model,
  choices,
  older,
  labels,
  pickModel,
  reasoning,
  disabled,
  manage,
}: {
  provider: Provider
  choose: (p: Provider) => void
  model: string
  choices: string[]
  older: string[]
  labels: Record<string, string>
  pickModel: (v: string) => void
  reasoning: Reasoning
  disabled: boolean
  manage: () => void
}) {
  const effort = reasoning.effort || reasoning.defaultEffort
  const option = (name: string) => ({
    id: "model:" + name,
    label: labels[name] ?? name,
    checked: name === model,
  })
  const controls = [
    {
      key: "agent",
      title: "Agent",
      value: names[provider],
      options: providers.map((p) => ({
        id: "agent:" + p,
        label: names[p],
        checked: p === provider,
      })),
    },
    {
      key: "model",
      title: "Model",
      value: labels[model] || model || reasoning.defaultModel || "Auto",
      options: [
        // A server has no default of its own to fall back on.
        ...(provider === "api"
          ? []
          : [
              {
                id: "model:",
                label: reasoning.defaultModel
                  ? "Default · " + reasoning.defaultModel
                  : reasoning.automatic,
                checked: !model,
              },
            ]),
        ...choices.map(option),
        ...(older.length
          ? [{ label: "Older models", children: older.map(option) }]
          : []),
        ...(provider === "api"
          ? [
              ...(choices.length ? [{ label: "-" }] : []),
              { id: "connections", label: "Manage Connections…" },
            ]
          : []),
      ],
    },
    {
      key: "effort",
      title: "Reasoning effort",
      value: effort ? effortLabel(effort) : "Auto",
      options: [
        {
          id: "effort:",
          label: effortDefault(reasoning),
          checked: !reasoning.effort,
        },
        ...reasoning.options.map((level) => ({
          id: "effort:" + level,
          label: effortLabel(level),
          checked: level === reasoning.effort,
        })),
      ],
    },
  ]
  async function open(button: HTMLButtonElement, key?: string) {
    const options = key
      ? controls.find((item) => item.key === key)!.options
      : controls.flatMap<MenuItem>((control, i) => [
          ...(i ? [{ label: "-" }] : []),
          { label: control.title, header: true },
          ...control.options,
        ])
    const selected = await window.chop.menu(options)
    if (!selected || !button.isConnected || button.disabled) return
    const picked = providers.find((p) => selected === "agent:" + p)
    if (picked) choose(picked)
    if (selected === "connections") manage()
    if (selected.startsWith("model:")) pickModel(selected.slice(6))
    if (selected.startsWith("effort:")) reasoning.pick(selected.slice(7))
  }
  return (
    <AgentControls
      controls={controls}
      automatic={reasoning.automatic}
      disabled={disabled}
      open={open}
    />
  )
}
// Earlier replies stored their limits as a sentence, such as
// “5h · 14% used · resets …”. Its date is in a past locale, so leave it out.
function planLimits(limits: Progress["limits"]): PlanLimit[] {
  if (!limits) return []
  if (typeof limits !== "string") return limits
  return [...limits.matchAll(/(\w+) · (\d+)% used/g)].map(
    ([, label, used]) => ({ label, used: Number(used) })
  )
}
function resetLabel(at: number | undefined, now: number) {
  if (!at || at <= now) return ""
  const date = new Date(at)
  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
  if (date.toDateString() === new Date(now).toDateString())
    return "resets " + time
  const day: Intl.DateTimeFormatOptions =
    at - now < 6 * 86400000
      ? { weekday: "short" }
      : { month: "short", day: "numeric" }
  return "resets " + date.toLocaleDateString(undefined, day) + " " + time
}
function Gauge({
  percent,
  title,
  children,
}: {
  percent: number
  title?: string
  children: ReactNode
}) {
  const level = percent >= 95 ? "full" : percent >= 80 ? "high" : undefined
  return (
    <span className="gauge" data-level={level} title={title}>
      <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
        <circle cx={7} cy={7} r={5.5} />
        <circle
          cx={7}
          cy={7}
          r={5.5}
          pathLength={100}
          strokeDasharray={Math.max(3, Math.min(100, percent)) + " 100"}
        />
      </svg>
      {children}
    </span>
  )
}
function Usage({
  data,
}: {
  data: Pick<Progress, "tokens" | "contextSize" | "limits">
}) {
  const { tokens, contextSize } = data
  const [now] = useState(() => Date.now())
  const limits = planLimits(data.limits)
  if (!tokens && !limits.length) return null
  const context =
    tokens && contextSize ? Math.round((tokens / contextSize) * 100) : 0
  return (
    <div className="token-usage">
      {!!tokens &&
        (contextSize ? (
          <Gauge
            percent={context}
            title={
              tokens.toLocaleString() +
              " of " +
              contextSize.toLocaleString() +
              " tokens"
            }
          >
            {context}% context
          </Gauge>
        ) : (
          <span>{tokens.toLocaleString()} tokens in context</span>
        ))}
      {limits.map(({ label, used, resetsAt }) => {
        const reset = resetLabel(resetsAt, now)
        return (
          <Gauge
            key={label}
            percent={used}
            title={
              resetsAt
                ? "Resets " + new Date(resetsAt).toLocaleString()
                : undefined
            }
          >
            {used}% of {/^\d/.test(label) ? label : label.toLowerCase()} limit
            {reset && <small>{reset}</small>}
          </Gauge>
        )
      })}
    </div>
  )
}
const tables = [remarkTables]
// Memoised, because an open chat redraws many times a second while the agent
// writes, and each finished reply has Markdown to read again.
export const Reply = memo(function Reply({
  usage,
  saveStyle,
  resolvedModel,
  workers,
  id,
  text,
  provider,
}: {
  usage?: Pick<Progress, "tokens" | "contextSize" | "limits">
  saveStyle?: (text: string) => void
  resolvedModel?: string
  workers?: Progress["workers"]
  text: string
  provider: Provider
  id?: string
}) {
  const [copy, showCopy] = useState("Copy")
  const [missing, setMissing] = useState(false)
  return (
    <article className="reply">
      <strong>
        {names[provider]}
        {resolvedModel &&
          " · " +
            (provider === "api" ? resolvedModel : modelName(resolvedModel))}
        {id && (
          <button
            className="copy-reply"
            aria-label="Copy reply"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text)
                showCopy("Copied")
              } catch {
                showCopy("Couldn’t copy")
              }
              setTimeout(() => showCopy("Copy"), 1600)
            }}
          >
            {copy}
          </button>
        )}
        {saveStyle && (
          <button className="copy-reply" onClick={() => saveStyle(text)}>
            Save as style
          </button>
        )}
      </strong>
      <Subagents workers={workers} outcome="done" />
      <Markdown
        skipHtml
        remarkPlugins={tables}
        components={{
          table: ({ children }) => (
            // Focusable, so the arrow keys can scroll a wide table.
            <div
              className="reply-table"
              role="region"
              aria-label="Table"
              tabIndex={0}
            >
              <table>{children}</table>
            </div>
          ),
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ children, href }) =>
            id && href && /^(?:\.\/)?[^./:?#][^:?#]*$/.test(href) ? (
              <button
                className="output-link"
                title="Show in Finder"
                onClick={() =>
                  window.chop
                    .output(id, href)
                    .then((ok) => setMissing(!ok))
                    .catch(() => setMissing(true))
                }
              >
                {children} <Icon icon={ArrowUpRight01Icon} size={13} />
              </button>
            ) : href && /^https?:\/\//i.test(href) ? (
              <WebLink href={href}>{children}</WebLink>
            ) : (
              <span>
                {children} {href}
              </span>
            ),
        }}
      >
        {text}
      </Markdown>
      {missing && (
        <small role="status">File unavailable in this video folder.</small>
      )}
      {usage && <Usage data={usage} />}
    </article>
  )
})
type Worker = NonNullable<Progress["workers"]>[number]
const agents = (n: number) => n + (n === 1 ? " agent" : " agents")
// A part of a storyboard is named after its scenes. Other agents research, or
// edit a video each, so they aren't said to have built this one.
const isPart = (w: Worker) => /^Scenes? \d+(\s*[–-]\s*\d+)?$/.test(w.label)
const isActive = (w: Worker) =>
  w.status === "starting" || w.status === "running"
function agentSummary(workers: Worker[], outcome: "live" | "done" | "error") {
  const count = (status: Worker["status"]) =>
    workers.filter((w) => w.status === status).length
  const working = workers.filter(isActive).length
  const done = count("completed")
  const open =
    outcome === "error"
      ? workers.filter((w) => w.status === "failed")
      : workers.filter((w) => w.status === "failed" && !isPart(w))
  const unfinished = open.length ? open.length + " didn’t finish" : ""
  const join = (parts: (string | false)[]) => parts.filter(Boolean).join(" · ")
  if (outcome === "live" && working)
    return join([
      agents(working) + " working",
      done > 0 && done + " done",
      unfinished,
    ])
  if (outcome !== "done")
    return join([
      done > 0 && agents(done) + " done",
      unfinished,
      count("stopped") > 0 && count("stopped") + " stopped",
      !done && !unfinished && !count("stopped") && agents(workers.length),
    ])
  const built = workers.filter(isPart)
  const others = workers.length - built.length
  return join([
    built.some((w) => w.status === "completed") &&
      "Built by " + agents(built.length),
    others > 0 && (built.length ? others : agents(others)) + " helped",
    unfinished,
    built.length > 0 &&
      !built.some((w) => w.status === "completed") &&
      "Finished by the main agent",
  ])
}
function agentState(w: Worker, outcome: "live" | "done" | "error") {
  if (isActive(w))
    return w.activity || (w.status === "starting" ? "Starting" : "Working")
  if (w.status === "completed") return "Done"
  // Another agent or the main one finishes a part that comes back incomplete.
  if (isPart(w) && outcome !== "error") return "Passed to the main agent"
  return w.status === "failed" ? "Didn’t finish" : "Stopped"
}
function Subagents({
  workers: all,
  outcome,
}: {
  workers: Progress["workers"]
  outcome: "live" | "done" | "error"
}) {
  if (!all?.length) return null
  // A second try at a part takes the place of the first.
  const workers = all.flatMap((w, i) => {
    if (!isPart(w)) return w
    const tries = all.filter((other) => other.label === w.label)
    return tries[0] === all[i] ? tries.at(-1)! : []
  })
  return (
    <details className="subagents" open={outcome === "live"}>
      <summary>
        <Icon icon={HierarchyIcon} size={15} />
        <span>{agentSummary(workers, outcome)}</span>
        <Icon icon={ArrowDown01Icon} size={14} />
      </summary>
      <ol className="activity-log" aria-label="Agents">
        {workers.map((w) => {
          const passed = isPart(w) && outcome !== "error"
          const failed = w.status === "failed" && !passed
          return (
            <li
              key={w.id}
              data-state={
                w.status === "failed" && !failed ? "passed" : w.status
              }
            >
              {isActive(w) ? (
                <i className="spinner" />
              ) : (
                <Icon
                  icon={
                    w.status === "completed"
                      ? Tick02Icon
                      : failed
                        ? AlertCircleIcon
                        : passed
                          ? ArrowTurnBackwardIcon
                          : StopCircleIcon
                  }
                  size={14}
                />
              )}
              <span>{w.label}</span>
              <span>{agentState(w, outcome)}</span>
            </li>
          )
        })}
      </ol>
    </details>
  )
}
function elapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return seconds + "s"
  return (
    Math.floor(seconds / 60) +
    "m " +
    String(seconds % 60).padStart(2, "0") +
    "s"
  )
}
function Activity({ job, id }: { job: Progress; id: string }) {
  const [now, tick] = useState(() => Date.now())
  useEffect(() => {
    const clock = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(clock)
  }, [])
  const steps = job.steps ?? []
  const current = steps.findLast((step) => !step.ended)
  const plan = job.plan ?? []
  const inProgress = plan.find((task) => task.status === "inProgress")
  const waiting = job.questions
    ? "Waiting for your answer"
    : job.approval
      ? "Waiting for permission"
      : null
  const title =
    waiting ||
    job.retryStatus ||
    current?.label ||
    inProgress?.step ||
    job.activity
  const detail = !waiting && !job.retryStatus && current?.detail
  const hasDetails = Boolean(steps.length || plan.length)
  const heading = (
    <>
      {waiting ? (
        <Icon icon={AlertCircleIcon} size={15} />
      ) : (
        <i className="spinner" />
      )}
      <span className="activity-title" role="status">
        {title}
        {detail && <span> · {detail}</span>}
      </span>
      {job.started && <time>{elapsed(now - job.started)}</time>}
    </>
  )
  return (
    <div className="agent-activity">
      {hasDetails ? (
        <details>
          <summary title="Show recent activity">
            {heading}
            <Icon icon={ArrowDown01Icon} size={14} />
          </summary>
          {plan.length > 0 && (
            <ol className="activity-log agent-plan" aria-label="Agent plan">
              {plan.map(({ step, status }, index) => (
                <li key={index} data-state={status}>
                  {status === "completed" ? (
                    <Icon icon={Tick02Icon} size={14} />
                  ) : status === "inProgress" ? (
                    <i className="spinner" />
                  ) : (
                    <span className="plan-index">{index + 1}</span>
                  )}
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          )}
          {steps.length > 0 && (
            <ol className="activity-log" aria-label="Recent agent activity">
              {steps
                .slice()
                .reverse()
                .map((step) => (
                  <li key={step.id}>
                    {step.ended ? (
                      <Icon
                        icon={step.failed ? AlertCircleIcon : Tick02Icon}
                        size={14}
                      />
                    ) : (
                      <i className="spinner" />
                    )}
                    <span>
                      {step.label}
                      {step.detail && <span> · {step.detail}</span>}
                      {step.failed && " · Failed"}
                    </span>
                    <time>{elapsed((step.ended ?? now) - step.started)}</time>
                  </li>
                ))}
            </ol>
          )}
        </details>
      ) : (
        <div className="activity-current">{heading}</div>
      )}
      <button
        className="pill"
        onClick={() => window.chop.stop(id)}
        data-command="Stop agent"
      >
        Stop
      </button>
    </div>
  )
}
export function Turn({
  job,
  id,
  provider,
  retry,
  setup,
}: {
  job?: Progress
  id: string
  provider: Provider
  retry: () => void
  setup: () => void
}) {
  if (!job || job.error)
    return (
      <div className="turn">
        {job?.error && <div role="status">{job.error}</div>}
        {job?.error &&
          /install|sign[ -]?in|authenticat|log[ -]?in|connection|nothing is listening/i.test(
            job.error
          ) && (
            <button className="pill" onClick={setup}>
              Set up Cast Rapid
            </button>
          )}
        <Subagents workers={job?.workers} outcome="error" />
        <button className="pill" onClick={retry}>
          Send to {names[provider]}
        </button>
      </div>
    )
  return (
    <div className="turn">
      {job.text && (
        <Reply
          text={job.text}
          provider={job.provider}
          resolvedModel={job.resolvedModel}
        />
      )}
      <Usage data={job} />
      <Activity job={job} id={id} />
      <Subagents workers={job.workers} outcome="live" />
      <SneakPeek key={id} id={id} />
      {job.questions ? (
        <form
          key={job.requestId}
          className="permission"
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            void window.chop.approve(
              id,
              job.requestId!,
              job.questions!.map((_, i) => String(data.get(String(i))))
            )
          }}
        >
          {job.questions.map((q, i) => (
            <label key={i}>
              {q.question}
              <input
                name={String(i)}
                type={q.isSecret ? "password" : "text"}
                required
                list={"answers-" + i}
              />
              <datalist id={"answers-" + i}>
                {q.options?.map((o) => (
                  <option key={o.label} value={o.label}>
                    {o.description}
                  </option>
                ))}
              </datalist>
            </label>
          ))}
          <button className="pill" type="submit">
            Continue
          </button>
        </form>
      ) : (
        job.approval && (
          <div className="permission">
            <strong>
              {job.batchRequest
                ? "Include these videos in this thread?"
                : (job.provider === "api"
                    ? "Your model"
                    : names[job.provider]) + " requests permission"}
            </strong>
            <pre>{job.approval}</pre>
            <div className="row">
              <button
                onClick={() => window.chop.approve(id, job.requestId!, false)}
              >
                Decline
              </button>
              {job.rules && (
                <button
                  className="allow-thread"
                  title={
                    "Stop asking in this thread for:\n" + job.rules.join("\n")
                  }
                  onClick={() =>
                    window.chop.approve(id, job.requestId!, "thread")
                  }
                >
                  Allow for this thread
                </button>
              )}
              <button
                className="pill"
                onClick={() => window.chop.approve(id, job.requestId!, true)}
              >
                {job.batchRequest ? "Include and continue" : "Allow once"}
              </button>
            </div>
          </div>
        )
      )}
    </div>
  )
}
