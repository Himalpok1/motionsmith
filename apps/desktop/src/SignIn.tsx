import { useEffect, useRef, useState } from "react"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { message } from "./community"

// GitHub shows a page that asks for a short code. The app never sees a
// password, and only learns the person's GitHub name.
export function SignIn({ done }: { done: () => void }) {
  const [code, setCode] = useState<{ code: string; url: string }>()
  const [busy, working] = useState(false)
  const [problem, warn] = useState("")
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void window.chop.community("cancelSignIn")
    }
  }, [])
  async function start() {
    if (busy) return
    working(true)
    warn("")
    try {
      const next = await window.chop.community("signIn")
      if (!mounted.current) return
      setCode(next)
      const result = await window.chop.community("finishSignIn")
      if (!mounted.current) return
      if (result === "done") done()
      if (result === "denied") warn("The sign-in was cancelled on GitHub.")
      if (result === "expired") warn("The code ran out. Get a new one.")
    } catch (e) {
      if (mounted.current) warn(message(e))
    } finally {
      if (mounted.current) {
        setCode(undefined)
        working(false)
      }
    }
  }
  return (
    <div className="sign-in">
      {code ? (
        <>
          <p>Enter this code on GitHub:</p>
          <output aria-label="Sign-in code">{code.code}</output>
          <div className="row">
            <button
              autoFocus
              className="pill primary"
              onClick={async () => {
                await navigator.clipboard.writeText(code.code).catch(() => {})
                await window.chop.openLink(code.url)
              }}
            >
              Copy code and open GitHub
              <Icon icon={ArrowUpRight01Icon} size={14} />
            </button>
            <button
              className="pill"
              onClick={() => void window.chop.community("cancelSignIn")}
            >
              Cancel
            </button>
          </div>
          <small role="status">Waiting for GitHub…</small>
        </>
      ) : (
        <button className="pill primary" disabled={busy} onClick={start}>
          {busy ? "Starting…" : "Sign in with GitHub"}
        </button>
      )}
      {problem && <small role="alert">{problem}</small>}
    </div>
  )
}
