import { useEffect, useRef, useState } from "react"
import {
  ArrowLeft02Icon,
  ArrowUpRight01Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import { samples, type Style } from "./prompt"
import { SignIn } from "./SignIn"
import { StyleStage, StyleTile } from "./StyleTile"
import { message, useMember } from "./community"
import "./shared.css"

const states = {
  waiting: "Waiting for review",
  public: "Public",
  declined: "Not shared",
}

export function SharedStyles({
  search,
  onShare,
  onAdded,
}: {
  search: string
  onShare: (style: Style) => void
  onAdded: (style: Style) => void
}) {
  const { member, problem: offline, refresh } = useMember()
  const [found, setFound] = useState<{ styles: Style[]; more: boolean }>()
  const [queue, setQueue] = useState<Style[]>([])
  const [open, setOpen] = useState<Style>()
  const [signingIn, signIn] = useState(false)
  const [leaving, confirmLeaving] = useState(false)
  const [problem, warn] = useState("")
  const [loading, load] = useState(false)
  // Raised to read everything again after a change.
  const [round, again] = useState(0)
  const query = search.trim()
  useEffect(() => {
    let current = true
    const wait = setTimeout(
      () =>
        window.chop.community("list", { search: query, page: 0 }).then(
          (next) => {
            if (!current) return
            setFound(next)
            warn("")
          },
          (e) => current && warn(message(e))
        ),
      query ? 300 : 0
    )
    return () => {
      current = false
      clearTimeout(wait)
    }
  }, [query, round])
  const admin = !!member?.admin
  useEffect(() => {
    if (!admin) return
    let current = true
    window.chop.community("queue").then(
      (next) => current && setQueue(next),
      (e) => current && warn(message(e))
    )
    return () => {
      current = false
    }
  }, [admin, round])
  const page = useRef(0)
  useEffect(() => {
    page.current = 0
  }, [query, round])
  function reload() {
    setOpen(undefined)
    void refresh()
    again((n) => n + 1)
  }
  if (open)
    return (
      <SharedDetail
        key={open.shared!.id + open.shared!.version}
        listed={open}
        login={member?.login}
        admin={admin}
        back={() => setOpen(undefined)}
        changed={reload}
        onAdded={onAdded}
      />
    )
  const mine = samples.filter((s) => s.id && !s.community)
  return (
    <div className="shared-styles">
      <section className="shared-account" aria-label="Your account">
        {member ? (
          <>
            <p>
              Signed in as <b>{member.login}</b>
            </p>
            {mine.length > 0 && (
              <button
                className="pill primary"
                aria-haspopup="menu"
                onClick={async () => {
                  const id = await window.chop.menu(
                    mine.map((s) => ({
                      id: s.id!,
                      label: s.displayName || s.name,
                    }))
                  )
                  const style = mine.find((s) => s.id === id)
                  if (style) onShare(style)
                }}
              >
                Share a style
              </button>
            )}
            <button
              className="style-more"
              aria-label="Account actions"
              aria-haspopup="menu"
              onClick={async () => {
                const choice = await window.chop.menu([
                  { id: "out", label: "Sign Out" },
                  { label: "-" },
                  { id: "leave", label: "Delete Account and Shared Styles…" },
                ])
                if (choice === "leave") confirmLeaving(true)
                if (choice === "out") {
                  await window.chop.community("signOut")
                  setQueue([])
                  reload()
                }
              }}
            >
              <Icon icon={MoreHorizontalIcon} size={16} />
            </button>
          </>
        ) : member === null ? (
          <>
            <p>
              Styles that other people made. Sign in to share your own.
              {!signingIn && " You can look around and add styles without it."}
            </p>
            {signingIn ? (
              <SignIn
                done={() => {
                  signIn(false)
                  reload()
                }}
              />
            ) : (
              <button className="pill" onClick={() => signIn(true)}>
                Sign in to share
              </button>
            )}
          </>
        ) : (
          <p role="status">Checking your sign-in…</p>
        )}
      </section>
      {leaving && (
        <section
          className="shared-confirm"
          role="alertdialog"
          aria-label="Delete account"
        >
          <p>
            Delete your account on castrapid.com and everything you shared? The
            styles on this Mac stay, and so do copies that other people added.
          </p>
          <button
            autoFocus
            className="pill"
            onClick={() => confirmLeaving(false)}
          >
            Cancel
          </button>
          <button
            className="pill danger"
            onClick={async () => {
              try {
                await window.chop.community("leave")
                confirmLeaving(false)
                setQueue([])
                reload()
              } catch (e) {
                warn(message(e))
              }
            }}
          >
            Delete account
          </button>
        </section>
      )}
      {(problem || offline) && (
        <div className="style-empty">
          <p role="alert">{problem || offline}</p>
          <button className="pill" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {admin && queue.length > 0 && (
        <Shelf label="To review" styles={queue} open={setOpen} />
      )}
      {!query && !!member?.styles.length && (
        <Shelf
          label="Shared by you"
          styles={member.styles}
          open={setOpen}
          state
        />
      )}
      {found && !!found.styles.length && (
        <Shelf
          label={query ? "Results" : "From everyone"}
          styles={found.styles}
          open={setOpen}
        />
      )}
      {found?.more && (
        <button
          className="pill shared-more"
          disabled={loading}
          onClick={async () => {
            load(true)
            try {
              const next = await window.chop.community("list", {
                search: query,
                page: page.current + 1,
              })
              page.current++
              setFound({
                styles: [...found.styles, ...next.styles],
                more: next.more,
              })
            } catch (e) {
              warn(message(e))
            } finally {
              load(false)
            }
          }}
        >
          {loading ? "Loading…" : "Show more"}
        </button>
      )}
      {found && !found.styles.length && !problem && (
        <div className="style-empty">
          <p>
            {query
              ? "No shared styles match that."
              : "No one has shared a style yet. Yours could be the first."}
          </p>
        </div>
      )}
      {!found && !problem && <p role="status">Loading shared styles…</p>}
    </div>
  )
}

function Shelf({
  label,
  styles,
  open,
  state,
}: {
  label: string
  styles: Style[]
  open: (style: Style) => void
  state?: boolean
}) {
  return (
    <section aria-label={label}>
      <h3 className="group-name">
        {label}
        <small>{styles.length}</small>
      </h3>
      <div className="tile-grid">
        {styles.map((s) => (
          <div className="shared-tile" key={s.shared!.id}>
            <StyleTile style={s} onClick={() => open(s)} />
            <small>
              {state ? states[s.shared!.status] : "by " + s.shared!.author}
            </small>
          </div>
        ))}
      </div>
    </section>
  )
}

function SharedDetail({
  listed,
  login,
  admin,
  back,
  changed,
  onAdded,
}: {
  listed: Style
  login?: string
  admin: boolean
  back: () => void
  changed: () => void
  onAdded: (style: Style) => void
}) {
  // The list leaves out the instructions. They come with the page.
  const [full, setFull] = useState<Style>()
  const [busy, working] = useState("")
  const [asking, ask] = useState<"withdraw" | "decline">()
  const [note, setNote] = useState("")
  const [copied, setCopied] = useState(false)
  const [problem, warn] = useState("")
  const heading = useRef<HTMLHeadingElement>(null)
  const shared = (full ?? listed).shared!
  useEffect(() => {
    let current = true
    window.chop.community("style", listed.shared!.id).then(
      (next) => current && setFull(next),
      (e) => current && warn(message(e))
    )
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest(".page-results")?.scrollTo(0, 0)
    return () => {
      current = false
    }
  }, [listed])
  async function run(name: string, task: () => Promise<void>) {
    if (busy) return
    working(name)
    warn("")
    try {
      await task()
    } catch (e) {
      warn(message(e))
    } finally {
      working("")
    }
  }
  const style = full ?? listed
  const own = login === shared.author
  const added = samples.find((s) => s.community?.id === shared.id)
  const review = admin && shared.status === "waiting"
  return (
    <div
      className="style-detail shared-detail"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return
        e.stopPropagation()
        if (asking) ask(undefined)
        else back()
      }}
    >
      <button className="detail-back" onClick={back}>
        <Icon icon={ArrowLeft02Icon} size={16} strokeWidth={2} />
        Shared
      </button>
      <div className="detail-main">
        <div className="detail-side">
          <StyleStage style={style} />
        </div>
        <div className="detail-copy">
          <small>
            {shared.status === "public"
              ? "Shared by " + shared.author
              : `${states[shared.status]} · ${shared.author}`}
          </small>
          <h2 ref={heading} tabIndex={-1}>
            {style.displayName}
          </h2>
          <p>{style.summary}</p>
          {listed.shared!.note && (
            <p className="shared-note">
              <b>From the reviewer:</b> {listed.shared!.note}
            </p>
          )}
          {!asking && (
            <div className="detail-actions">
              {review && (
                <>
                  <button
                    className="pill primary"
                    disabled={!full || !!busy}
                    onClick={() =>
                      run("approve", async () => {
                        await window.chop.community("decide", {
                          id: shared.id,
                          version: shared.version,
                          approve: true,
                        })
                        changed()
                      })
                    }
                  >
                    Approve
                  </button>
                  <button className="pill" onClick={() => ask("decline")}>
                    Decline
                  </button>
                </>
              )}
              {shared.status === "public" && (
                <>
                  <button
                    className="pill primary"
                    disabled={!full || !!busy || !!added}
                    onClick={() =>
                      run("add", async () => {
                        const saved = await window.chop.community("add", {
                          id: shared.id,
                          version: shared.version,
                        })
                        samples.push(saved)
                        onAdded(saved)
                      })
                    }
                  >
                    {added
                      ? "In My styles"
                      : busy === "add"
                        ? "Adding…"
                        : "Add to My styles"}
                  </button>
                  <button
                    className="pill"
                    onClick={() =>
                      run("copy", async () => {
                        await navigator.clipboard.writeText(shared.url)
                        setCopied(true)
                      })
                    }
                  >
                    {copied ? "Link copied" : "Copy link"}
                  </button>
                </>
              )}
              {own && (
                <button className="pill" onClick={() => ask("withdraw")}>
                  {shared.status === "public" ? "Stop sharing" : "Remove"}
                </button>
              )}
              {admin && !own && shared.status === "public" && (
                <button className="pill" onClick={() => ask("decline")}>
                  Take down
                </button>
              )}
            </div>
          )}
          {asking && (
            <form
              className="shared-ask"
              onSubmit={(e) => {
                e.preventDefault()
                void run(asking, async () => {
                  if (asking === "withdraw")
                    await window.chop.community("withdraw", shared.id)
                  else
                    await window.chop.community("decide", {
                      id: shared.id,
                      version: shared.version,
                      approve: false,
                      note,
                    })
                  changed()
                })
              }}
            >
              {asking === "withdraw" ? (
                <p>
                  Remove it from castrapid.com? Your own copy stays, and so do
                  copies that other people added.
                </p>
              ) : (
                <label>
                  Why? {shared.author} will see this.
                  <input
                    autoFocus
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
              )}
              <div className="detail-actions">
                <button
                  type="button"
                  className="pill"
                  autoFocus={asking === "withdraw"}
                  onClick={() => ask(undefined)}
                >
                  Cancel
                </button>
                <button type="submit" className="pill danger" disabled={!!busy}>
                  {asking === "withdraw"
                    ? "Remove"
                    : shared.status === "public"
                      ? "Take down"
                      : "Decline"}
                </button>
              </div>
            </form>
          )}
          {problem && <small role="alert">{problem}</small>}
        </div>
      </div>
      {(style.assets?.filter((a) => a.mime === "image/jpeg").length ?? 0) >
        1 && (
        <section aria-label="Pictures">
          <h3>Pictures</h3>
          <div className="tile-grid shared-pictures">
            {style
              .assets!.filter((a) => a.mime === "image/jpeg")
              .map((a) => (
                <img key={a.id} src={a.src} alt={a.name} loading="lazy" />
              ))}
          </div>
        </section>
      )}
      <section aria-label="Instructions">
        <h3>Instructions</h3>
        <p className="shared-hint">
          Your agent follows this text when you use the style. Read it before
          you {review ? "approve" : "add"} it.
        </p>
        {full ? (
          <pre className="shared-instructions">{full.detail}</pre>
        ) : (
          !problem && <p role="status">Loading…</p>
        )}
      </section>
      {!!full?.links?.length && (
        <section aria-label="References">
          <h3>References</h3>
          {full.links.map((href) => (
            <button
              key={href}
              className="shared-link"
              title={href}
              onClick={() => window.chop.openLink(href)}
            >
              <span>{href}</span>
              <Icon icon={ArrowUpRight01Icon} size={13} />
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
