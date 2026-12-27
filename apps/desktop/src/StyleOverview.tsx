import { useState } from "react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { samples, type Style } from "./prompt"
import { kindOf, kinds, sections, styleKey, type Kind } from "./style-kinds"
import { StyleFacts, StyleStage, StyleTile } from "./StyleTile"

// One item from every group first, so a row shows the range of its kind.
function varied(list: Style[], count: number) {
  const rows = sections(list).map(({ items }) => [...items])
  const picked: Style[] = []
  for (let i = 0; picked.length < Math.min(count, list.length); i++) {
    const next = rows[i % rows.length].shift()
    if (next) picked.push(next)
  }
  return picked
}

// The front page of the section: one style playing, then a row of each kind.
export function StyleOverview({
  browse,
  open,
  onUse,
  onExample,
}: {
  browse: (kind: Kind) => void
  open: (style: Style) => void
  onUse?: (style: Style) => void
  onExample?: (style: Style) => void
}) {
  const looks = samples.filter((s) => kindOf(s) === "looks")
  // Another look every day.
  const [day] = useState(() => Math.floor(Date.now() / 86400000))
  const featured = looks[(day * 7) % (looks.length || 1)]
  return (
    <div className="style-overview">
      {featured && (
        <section className="style-featured" aria-label="Look of the day">
          <button
            className="featured-stage"
            aria-label={"Open " + (featured.displayName || featured.name)}
            onClick={() => open(featured)}
          >
            <StyleStage style={featured} />
          </button>
          <div className="detail-copy">
            <small>Look of the day</small>
            <h2>{featured.displayName || featured.name}</h2>
            <p>{featured.summary}</p>
            <StyleFacts style={featured} />
            <div className="detail-actions">
              {onUse && (
                <button
                  className="pill primary"
                  onClick={() => onUse(featured)}
                >
                  Use this look
                </button>
              )}
              {onExample && featured.example && (
                <button className="pill" onClick={() => onExample(featured)}>
                  Try its example
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      {kinds.map((kind) => {
        const shelf = samples.filter((s) => kindOf(s) === kind.id)
        if (!shelf.length) return null
        return (
          <section key={kind.id} aria-label={kind.label}>
            <div className="shelf-heading">
              <h3>{kind.label}</h3>
              <p>{kind.about}</p>
              <button onClick={() => browse(kind.id)}>
                See all {shelf.length}
                <Icon icon={ArrowRight01Icon} size={14} strokeWidth={2} />
              </button>
            </div>
            <div className="tile-row">
              {varied(shelf, 4).map((s) => (
                <StyleTile
                  key={styleKey(s)}
                  style={s}
                  onClick={() => open(s)}
                />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
