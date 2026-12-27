import "./buddy.css"

export type Mood = "happy" | "working" | "asking" | "asleep" | "party"

// The icon's keyframe with a face. The parts move in CSS, so a hidden or
// reduced-motion window costs nothing.
export function BuddyFace({ mood = "happy" }: { mood?: Mood }) {
  return (
    <g className="buddy" data-mood={mood}>
      <ellipse className="buddy-shadow" cx="50" cy="96" rx="22" ry="3.4" />
      <g className="buddy-body">
        <rect
          className="buddy-skin"
          x="19"
          y="19"
          width="62"
          height="62"
          rx="19"
          transform="rotate(45 50 50)"
        />
        <g className="buddy-face">
          <g className="buddy-eyes">
            <rect x="35.8" y="40" width="7.6" height="13" rx="3.8" />
            <rect x="56.6" y="40" width="7.6" height="13" rx="3.8" />
          </g>
          <circle className="buddy-cheek" cx="30.5" cy="57.5" r="4.4" />
          <circle className="buddy-cheek" cx="69.5" cy="57.5" r="4.4" />
          <path
            className="buddy-smile"
            d={
              mood === "party"
                ? "M43 58.5q7 8 14 0"
                : mood === "asking"
                  ? "M45.5 61h9"
                  : "M45 59.5q5 4.5 10 0"
            }
          />
        </g>
      </g>
    </g>
  )
}

export function Buddy({ mood, size = 72 }: { mood?: Mood; size?: number }) {
  return (
    <svg
      className="buddy-art"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <BuddyFace mood={mood} />
    </svg>
  )
}
