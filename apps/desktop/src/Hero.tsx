import { useId } from "react"
import { BuddyFace } from "./Buddy"

// The Motionsmith mark drawn as motion: a square eases along the curve, and
// the closer its outlines sit, the slower it moves there.
const point = (t: number): [number, number] => {
  const half = t < 0.5 ? t * 2 : (1 - t) * 2
  const ease = half * half * (3 - 2 * half)
  return [12 + 236 * t, 68 - 52 * ease]
}
const line = Array.from({ length: 61 }, (_, i) => point(i / 60))
const trail = Array.from({ length: 17 }, (_, i) => point(i / 16))
const keys = [0, 8, 16]
const diamond = ([x, y]: [number, number], r: number) =>
  `M${x} ${y - r} ${x + r} ${y} ${x} ${y + r} ${x - r} ${y}Z`

export function MotionCurve() {
  // Two of these can be on the page, and one of them hidden.
  const id = useId()
  return (
    <svg viewBox="0 0 260 80" aria-hidden="true">
      <linearGradient id={id}>
        <stop offset="0" stopColor="#ff7a5c" />
        <stop offset="0.35" stopColor="#ff8dbd" />
        <stop offset="0.65" stopColor="#9e80ff" />
        <stop offset="1" stopColor="#5cb3ff" />
      </linearGradient>
      <path
        className="hero-curve"
        style={{ stroke: `url(#${id})` }}
        pathLength={1}
        d={"M" + line.map((p) => p.join(" ")).join(" ")}
      />
      {trail.map(
        (p, i) =>
          !keys.includes(i) && (
            <path
              key={i}
              className="hero-step"
              style={{ animationDelay: i * 34 + "ms" }}
              d={diamond(p, 6)}
            />
          )
      )}
      {keys.map((k, i) => (
        <path
          key={k}
          className="hero-key"
          style={{ animationDelay: k * 34 + "ms" }}
          data-key={i}
          d={diamond(trail[k], i === 1 ? 13 : 9)}
        />
      ))}
      {/* The top keyframe is the one with a face. */}
      <g transform="translate(99 -40) scale(0.62)">
        <g className="hero-buddy">
          <BuddyFace />
        </g>
      </g>
    </svg>
  )
}

export function Hero() {
  return (
    <div className="hero">
      <h1>Set something in motion</h1>
      <MotionCurve />
    </div>
  )
}
