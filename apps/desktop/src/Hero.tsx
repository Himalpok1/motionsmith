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

export function Hero() {
  return (
    <div className="hero">
      <h1>Set something in motion</h1>
      <svg viewBox="0 0 260 80" aria-hidden="true">
        <path
          className="hero-curve"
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
      </svg>
    </div>
  )
}
