// Flat artwork for the two trays: a clip with a keyframe on it, and a frame
// traced over another.
export function Artwork({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 40 36" fill="none" aria-hidden="true">
      {index ? (
        <>
          <path d="M3 3H27V23H3Z" fill="var(--art-back)" />
          <path
            d="M12 12H37V33H12Z"
            fill="var(--panel)"
            stroke="var(--ink)"
            strokeWidth="2"
          />
          <path d="M13 32 21 22 26 27 30 23 36 30V32Z" fill="var(--cobalt)" />
          <path d="M30 14.5 33 17.5 30 20.5 27 17.5Z" fill="var(--vermilion)" />
        </>
      ) : (
        <>
          <path
            d="M3 6H37V30H3Z"
            fill="var(--panel)"
            stroke="var(--ink)"
            strokeWidth="2"
          />
          <path d="M4 7H10V29H4ZM30 7H36V29H30Z" fill="var(--art-back)" />
          <path d="M20 10 28 18 20 26 12 18Z" fill="var(--amber)" />
        </>
      )}
    </svg>
  )
}
