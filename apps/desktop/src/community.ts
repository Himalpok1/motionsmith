import { useCallback, useEffect, useState } from "react"
import type { Member } from "./library"

// Electron puts its own words in front of an error from the main process.
export const message = (error: unknown) =>
  String(error).split("Error: ").at(-1) || "Something went wrong."

// Undefined while it loads, null when nobody is signed in.
export function useMember() {
  const [member, setMember] = useState<Member | null>()
  const [problem, warn] = useState("")
  const refresh = useCallback(
    () =>
      window.chop.community("me").then(
        (next) => {
          setMember(next)
          warn("")
        },
        (e) => {
          setMember((old) => old ?? null)
          warn(message(e))
        }
      ),
    []
  )
  useEffect(() => void refresh(), [refresh])
  return { member, problem, refresh }
}
