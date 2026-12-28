import { useState, type CSSProperties, type KeyboardEvent } from "react"
import {
  count,
  money,
  nameOf,
  type UsageRange,
  type UsageReport,
} from "./figures"
import { Buddy } from "./Buddy"

const makers = ["Claude", "Codex", "Your connections"]
const makerOf: Record<string, number> = { claude: 0, codex: 1, api: 2 }
const rangeName = (days: number) => (days === 1 ? "Today" : `Last ${days} days`)
const kinds: Record<string, string> = {
  video: "Making videos",
  style: "Creating styles",
  suggestions: "Style suggestions",
  artwork: "Style previews",
  asset: "Drawing assets",
  title: "Naming videos",
  helper: "Helper",
  other: "Other",
}
type Measure = "usd" | "tokens"

const hourName = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: "numeric" })
const dayName = (at: number, long = false) =>
  new Date(at).toLocaleDateString(undefined, {
    ...(long && { weekday: "short" }),
    day: "numeric",
    month: "short",
  })

// A round number above the highest bar, so the lines have readable values.
function ceiling(most: number) {
  if (!most) return 1
  const size = 10 ** Math.floor(Math.log10(most))
  return [1, 2, 4, 5, 10].map((n) => n * size).find((n) => n >= most)!
}

function Chart({ range, measure }: { range: UsageRange; measure: Measure }) {
  const [at, point] = useState<number>()
  const show = measure === "usd" ? money : count
  const { series } = range
  const top = ceiling(Math.max(...series.map((p) => p[measure])))
  const present = makers.map((_, i) => series.some((p) => p.split[i][measure]))
  const name = (time: number, long?: boolean) =>
    range.days === 1 ? hourName(time) : dayName(time, long)
  const shown = at === undefined ? undefined : series[at]
  const marks =
    range.days === 7
      ? series.map((_, i) => i)
      : [0, 0.25, 0.5, 0.75].map((n) => Math.round(n * series.length))
  function key(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    point((old) =>
      Math.min(
        series.length - 1,
        Math.max(0, old === undefined ? series.length - 1 : old + step)
      )
    )
  }
  return (
    <figure className="usage-chart">
      {present.filter(Boolean).length > 1 && (
        <figcaption>
          {makers.map(
            (maker, i) =>
              present[i] && (
                <span key={maker}>
                  <i data-series={i} />
                  {maker}
                </span>
              )
          )}
        </figcaption>
      )}
      <div
        className="usage-plot"
        role="group"
        aria-label={`${measure === "usd" ? "Cost" : "Tokens"} over time. Use the arrow keys to read each bar.`}
        tabIndex={0}
        onKeyDown={key}
        onBlur={() => point(undefined)}
        onPointerLeave={() => point(undefined)}
      >
        {[1, 0.5].map((part) => (
          <span
            key={part}
            className="usage-line"
            style={{ top: (1 - part) * 100 + "%" }}
          >
            {show(top * part)}
          </span>
        ))}
        <div className="usage-bars">
          {series.map((p, i) => (
            <div
              key={p.at}
              className={at === i ? "on" : ""}
              onPointerEnter={() => point(i)}
            >
              {p.split.map(
                (part, s) =>
                  part[measure] > 0 && (
                    <i
                      key={s}
                      data-series={s}
                      style={{ height: (part[measure] / top) * 100 + "%" }}
                    />
                  )
              )}
            </div>
          ))}
        </div>
        {shown && (
          <div
            className="usage-tip"
            role="status"
            style={{ "--at": (at! + 0.5) / series.length } as CSSProperties}
          >
            <b>{show(shown[measure])}</b>
            <small>{name(shown.at, true)}</small>
            {shown.split.map(
              (part, i) =>
                part[measure] > 0 && (
                  <span key={i}>
                    <i data-series={i} />
                    <b>{show(part[measure])}</b> {makers[i]}
                  </span>
                )
            )}
          </div>
        )}
      </div>
      <div className="usage-axis" data-days={range.days} aria-hidden="true">
        {marks.map((i) => (
          <span key={i} style={{ left: (i / series.length) * 100 + "%" }}>
            {name(series[i].at)}
          </span>
        ))}
      </div>
    </figure>
  )
}

export function UsagePanel({
  report,
  openVideo,
}: {
  report: UsageReport
  openVideo: (id: string) => void
}) {
  const [days, choose] = useState(() => {
    // Start with a range that has something in it.
    const first = report.ranges.find((r) => r.total.tokens)
    return Math.max(7, first?.days ?? 7)
  })
  const [measure, setMeasure] = useState<Measure>("usd")
  const range = report.ranges.find((r) => r.days === days)!
  const { total, previous } = range
  if (!report.ranges.at(-1)!.total.tokens)
    return (
      <div className="dash-empty">
        <Buddy size={76} />
        <h2>Nothing counted yet</h2>
        <p>
          Ask an agent for a video. The tokens it uses and what they would cost
          show up here.
        </p>
      </div>
    )
  const written = total.write + total.write1h
  const change =
    previous?.[measure] && total[measure]
      ? Math.round((total[measure] / previous[measure] - 1) * 100)
      : undefined
  const mostKind = Math.max(...range.kinds.map((k) => k[measure]), 0)
  return (
    <>
      <div className="usage-ranges" role="group" aria-label="Time">
        {report.ranges.map((r) => (
          <button
            key={r.days}
            type="button"
            aria-pressed={r.days === days}
            onClick={() => choose(r.days)}
          >
            <span>{rangeName(r.days)}</span>
            <b>{count(r.total.tokens)}</b>
            <small>tokens · {money(r.total.usd)}</small>
          </button>
        ))}
      </div>
      <p className="dash-note">
        Costs are what this would be at API prices. If you use a Claude or
        ChatGPT plan, you don’t pay them on top.
      </p>

      <section className="dash-card" aria-label="Over time">
        <div className="dash-card-head">
          <h2>{rangeName(days)}</h2>
          {change !== undefined && (
            <small>
              {change === 0
                ? "The same as before"
                : `${Math.abs(change)}% ${change > 0 ? "more" : "less"} than the ${days === 1 ? "same time yesterday" : `${days} days before`}`}
            </small>
          )}
          <div className="dash-switch" role="group" aria-label="Show">
            {(["usd", "tokens"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={measure === m}
                onClick={() => setMeasure(m)}
              >
                {m === "usd" ? "Cost" : "Tokens"}
              </button>
            ))}
          </div>
        </div>
        <Chart key={days} range={range} measure={measure} />
        <dl className="usage-parts">
          {(
            [
              ["New input", total.input, "What agents read for the first time"],
              ["Remembered", written, "Input kept so it can be read again"],
              ["Read again", total.cached, "Remembered input, much cheaper"],
              ["Written", total.output, "Replies, code and thinking"],
            ] as const
          ).map(([name, value, about]) => (
            <div key={name} title={about}>
              <dt>{name}</dt>
              <dd>{count(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {!range.models.length ? (
        <p className="dash-note">Nothing was used in this time.</p>
      ) : (
        <>
          <section aria-label="By model">
            <h2 className="section-name">By model</h2>
            <div className="usage-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Input</th>
                    <th scope="col">Read again</th>
                    <th scope="col">Output</th>
                    <th scope="col">Tokens</th>
                    <th scope="col">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {range.models.map((m) => (
                    <tr key={m.id}>
                      <th scope="row">
                        <i data-series={makerOf[m.provider]} />
                        <span>
                          {nameOf(m.name)}
                          <small>
                            {m.connection ?? makers[makerOf[m.provider]]}
                          </small>
                        </span>
                      </th>
                      <td>{count(m.input + m.write + m.write1h)}</td>
                      <td>{count(m.cached)}</td>
                      <td>{count(m.output)}</td>
                      <td>{count(m.tokens)}</td>
                      <td>
                        {m.onMac ? (
                          <span className="usage-free">Free on your Mac</span>
                        ) : m.usd || m.priced ? (
                          <b>{money(m.usd)}</b>
                        ) : (
                          <span className="usage-free">No price known</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="usage-two">
            <section aria-label="What it was for">
              <h2 className="section-name">What it was for</h2>
              <ul className="usage-list">
                {range.kinds.map((k) => (
                  <li key={k.id}>
                    <span>{kinds[k.id] ?? kinds.other}</span>
                    <b>{measure === "usd" ? money(k.usd) : count(k.tokens)}</b>
                    <i
                      style={{
                        width:
                          (mostKind ? (k[measure] / mostKind) * 100 : 0) + "%",
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
            {!!range.videos.length && (
              <section aria-label="Videos that used the most">
                <h2 className="section-name">Videos that used the most</h2>
                <ul className="usage-list">
                  {range.videos.map((v) => (
                    <li key={v.id}>
                      {v.exists ? (
                        <button type="button" onClick={() => openVideo(v.id)}>
                          {v.title}
                        </button>
                      ) : (
                        <span title="No longer in your library">{v.title}</span>
                      )}
                      <b>
                        {measure === "usd" ? money(v.usd) : count(v.tokens)}
                      </b>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}
      <details className="usage-days">
        <summary>{days === 1 ? "Every hour" : "Every day"} as a table</summary>
        <div className="usage-table">
          <table>
            <thead>
              <tr>
                <th scope="col">{days === 1 ? "Hour" : "Day"}</th>
                <th scope="col">Tokens</th>
                <th scope="col">Cost</th>
              </tr>
            </thead>
            <tbody>
              {range.series
                .filter((p) => p.tokens)
                .reverse()
                .map((p) => (
                  <tr key={p.at}>
                    <th scope="row">
                      {days === 1 ? hourName(p.at) : dayName(p.at, true)}
                    </th>
                    <td>{count(p.tokens)}</td>
                    <td>{money(p.usd)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="dash-note">
        {report.earlier &&
          "Work from before the Dashboard comes from the logs of Claude Code and Codex, so older days can be incomplete. "}
        Prices from Anthropic and OpenAI, checked on{" "}
        {new Date(report.checked + "T12:00").toLocaleDateString(undefined, {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
        . Everything here stays on your Mac.
      </p>
    </>
  )
}
