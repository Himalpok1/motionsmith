import { useState } from "react"
import { StylePreview } from "./StylePreview"
import { kindInfo, styleFacts } from "./style-kinds"
import type { Style } from "./prompt"

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches

// A picture of what a style makes. It plays while the pointer or focus is on it.
export function StyleTile({
  style,
  showKind,
  summary = true,
  ...props
}: {
  style: Style
  showKind?: boolean
  summary?: boolean
} & React.ComponentProps<"button">) {
  const [playing, play] = useState(false)
  return (
    <button
      type="button"
      {...props}
      className={"style-tile " + (props.className || "")}
      data-style={style.name}
      onMouseEnter={() => play(!still())}
      onMouseLeave={() => play(false)}
      onFocus={() => play(!still())}
      onBlur={() => play(false)}
    >
      <StylePreview style={style} animate={playing} />
      <span className="tile-copy">
        <b>{style.displayName || style.name}</b>
        {showKind && <small>{kindInfo(style).one}</small>}
        {summary && <span>{style.summary || style.detail}</span>}
      </span>
    </button>
  )
}

// The large moving picture beside or above the details of one style.
export function StyleStage({ style }: { style: Style }) {
  return (
    <div className="style-stage">
      <StylePreview
        key={style.id || style.name}
        style={style}
        animate={!still()}
      />
    </div>
  )
}

export function StyleFacts({ style }: { style: Style }) {
  const facts = styleFacts(style)
  if (!facts.length) return null
  return (
    <dl className="style-facts">
      {facts.map(({ name, text }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  )
}
