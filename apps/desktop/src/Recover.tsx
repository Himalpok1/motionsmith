import { useState } from "react"
import type { Thread } from "./library"

// Takes the place of the composer while part of a conversation can't be read.
export function Recover({
  damaged: { line, count },
  messages,
  recover,
  show,
}: {
  damaged: NonNullable<Thread["damaged"]>
  messages: number
  recover: () => Promise<void>
  show: () => void
}) {
  const [busy, working] = useState(false)
  const [failed, fail] = useState(false)
  return (
    <div className="handoff recover" role="alert">
      <span>
        {failed
          ? "Couldn’t save the recovered messages. Check the space on this Mac, then try again."
          : `Line ${line} of this conversation can’t be read${
              count > 1 ? `, and ${count - 1} more after it` : ""
            }. Your video is fine. Recover the ${
              messages === 1 ? "message" : messages + " messages"
            } above to go on. The damaged file is kept.`}
      </span>
      <button onClick={show}>Show in Finder</button>
      <button
        disabled={busy}
        onClick={async () => {
          working(true)
          await recover().catch(() => fail(true))
          working(false)
        }}
      >
        Recover messages
      </button>
    </div>
  )
}
