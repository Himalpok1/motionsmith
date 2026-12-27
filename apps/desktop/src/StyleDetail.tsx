import { ArrowLeft02Icon } from "@hugeicons/core-free-icons"
import { useContext, useLayoutEffect, useRef } from "react"
import { AssetTile } from "./AssetArt"
import { ManageAssets, styleKeyOf, useStyleAssets } from "./assets"
import { Icon } from "./Icon"
import { samples, type Style } from "./prompt"
import { kindInfo, kindOf, styleKey } from "./style-kinds"
import { StyleFacts, StyleStage, StyleTile } from "./StyleTile"

// One ready-made style, large and moving, with what it is good for.
export function StyleDetail({
  style,
  open,
  back,
  from,
  onUse,
  onExample,
  onCopy,
}: {
  style: Style
  open: (style: Style) => void
  back: () => void
  from: string
  onUse?: () => void
  onExample?: () => void
  onCopy?: () => void
}) {
  const kind = kindInfo(style)
  const shelf = samples.filter((s) => kindOf(s) === kind.id && s !== style)
  const related = [
    ...shelf.filter((s) => s.group === style.group),
    ...shelf.filter((s) => s.group !== style.group),
  ].slice(0, 4)
  const title = style.displayName || style.name
  const manageAssets = useContext(ManageAssets)
  const { assets } = useStyleAssets()
  const own = assets.filter((a) => styleKeyOf(a.style) === styleKeyOf(style))
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest(".page-results")?.scrollTo(0, 0)
  }, [style])
  return (
    <div className="style-detail">
      <button className="detail-back" onClick={back}>
        <Icon icon={ArrowLeft02Icon} size={16} strokeWidth={2} />
        {from}
      </button>
      <div className="detail-main">
        <div className="detail-side">
          <StyleStage style={style} />
          <div className="detail-extra">
            {style.example && (
              <figure>
                <figcaption>Example message</figcaption>
                <blockquote>{style.example}</blockquote>
              </figure>
            )}
            <span className="detail-handle">
              Type <b>#{style.name}</b> in a message to use it anywhere.
            </span>
          </div>
        </div>
        <div className="detail-copy">
          <small>{[kind.one, style.group].filter(Boolean).join(" · ")}</small>
          <h2 ref={heading} tabIndex={-1}>
            {title}
          </h2>
          <p>{style.summary}</p>
          <StyleFacts style={style} />
          <div className="detail-actions">
            {onUse && (
              <button
                className="pill primary"
                aria-label={"Use " + title}
                onClick={onUse}
              >
                Use this {kind.one.toLowerCase()}
              </button>
            )}
            {onExample && (
              <button className="pill" onClick={onExample}>
                Try this example
              </button>
            )}
            {onCopy && (
              <button className="pill" onClick={onCopy}>
                Make my own version
              </button>
            )}
            {kind.id === "looks" && (
              <button
                className="pill"
                onClick={() => manageAssets({ create: true, style })}
              >
                Create an asset
              </button>
            )}
          </div>
        </div>
      </div>
      {own.length > 0 && (
        <section aria-label="Assets for this style">
          <h3>Your assets for this style</h3>
          <div className="tile-grid">
            {own.slice(0, 8).map((a) => (
              <AssetTile
                key={a.id}
                asset={a}
                onClick={() => manageAssets({ asset: a.id })}
              />
            ))}
          </div>
        </section>
      )}
      {related.length > 0 && (
        <section aria-label="Similar styles">
          <h3>
            {related.every((s) => s.group === style.group) && style.group
              ? "More in " + style.group.toLowerCase().replace(/^3d$/, "3D")
              : "More " + kind.label.toLowerCase()}
          </h3>
          <div className="tile-grid">
            {related.map((s) => (
              <StyleTile key={styleKey(s)} style={s} onClick={() => open(s)} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
