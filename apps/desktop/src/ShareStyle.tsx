import { useEffect, useState } from "react"
import { Cancel01Icon, Link01Icon } from "@hugeicons/core-free-icons"
import { styleTitle } from "../style-name.mjs"
import { Icon } from "./Icon"
import type { Style } from "./prompt"
import { SignIn } from "./SignIn"
import { message, useMember } from "./community"
import { WorkspacePage } from "./WorkspacePage"
import "./shared.css"

const maxImages = 6
const maxLinks = 10

// Everything that will be public is on this page, and can be changed first.
export function ShareStyle({
  style,
  close,
  done,
}: {
  style: Style
  close: () => void
  done: () => void
}) {
  const { member, problem: offline, refresh } = useMember()
  const cover = style.cover && style.cover !== "none" ? style.cover : undefined
  const pictures = [
    ...new Set([
      ...(cover ? [cover] : []),
      ...(style.assets ?? []).flatMap((a) =>
        a.media && a.mime?.startsWith("image/") ? [a.media] : []
      ),
    ]),
  ]
  const [images, setImages] = useState(() => pictures.slice(0, maxImages))
  const [links, setLinks] = useState(() =>
    (style.links ?? []).slice(0, maxLinks)
  )
  const [clip, setClip] = useState<{ token: string; src: string } | null>()
  const [moving, setMoving] = useState(true)
  const [agreed, agree] = useState(false)
  const [busy, working] = useState(false)
  const [problem, warn] = useState("")
  const others = (style.assets ?? []).filter(
    (a) => !/^(image|video)\//.test(a.mime ?? "")
  )
  useEffect(() => {
    let current = true
    window.chop.community("clip", style.id!).then(
      (next) => current && setClip(next),
      () => current && setClip(null)
    )
    return () => {
      current = false
    }
  }, [style.id])
  const title = style.displayName || style.name
  const sent = member?.styles.some((s) => s.displayName === title)
  return (
    <WorkspacePage close={() => !busy && close()}>
      <div
        className="stylebook style-editor share-style"
        role="region"
        aria-label="Share style"
      >
        <div>
          <div className="row">
            <h2>Share “{title}”</h2>
            <button aria-label="Close sharing" disabled={busy} onClick={close}>
              <Icon icon={Cancel01Icon} size={17} />
            </button>
          </div>
          {member === undefined ? (
            <p role="status">Checking your sign-in…</p>
          ) : member === null ? (
            <div className="share-welcome">
              <p>
                Sign in to share this style with everyone who uses Cast Rapid.
                Your GitHub name appears next to it. Cast Rapid doesn’t get your
                password, email address or repositories.
              </p>
              <SignIn done={() => void refresh()} />
              {offline && <small role="alert">{offline}</small>}
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (busy) return
                const fields = new FormData(e.currentTarget)
                const useClip = moving && clip ? clip.token : undefined
                if (!images.length && !useClip)
                  return warn("Choose a picture or the moving preview.")
                working(true)
                warn("")
                try {
                  await window.chop.community("share", {
                    id: style.id!,
                    title: styleTitle(String(fields.get("title"))),
                    summary: String(fields.get("summary")).trim(),
                    detail: String(fields.get("detail")).trim(),
                    links,
                    images,
                    clip: useClip,
                    agreed,
                  })
                  done()
                } catch (e) {
                  warn(message(e))
                  // The session may have ended. This page then asks again.
                  void refresh()
                } finally {
                  working(false)
                }
              }}
            >
              <div className="style-fields scroll-fade">
                <p className="share-note">
                  This is exactly what other people will see, with your name,{" "}
                  <b>{member.login}</b>. Changes here don’t change your own
                  copy.
                  {sent &&
                    " If you shared this style before, the new version replaces it once it is approved."}
                </p>
                <label>
                  Name
                  <input
                    name="title"
                    required
                    maxLength={48}
                    defaultValue={title}
                  />
                </label>
                <label>
                  Description
                  <input
                    name="summary"
                    required
                    maxLength={240}
                    defaultValue={style.summary}
                    placeholder="What does it look like, and what is it good for?"
                  />
                </label>
                <label>
                  Instructions
                  <textarea
                    name="detail"
                    required
                    rows={8}
                    maxLength={20000}
                    defaultValue={style.detail}
                  />
                </label>
                <fieldset>
                  <legend>Moving preview</legend>
                  {clip === undefined ? (
                    <small role="status">Making a six-second preview…</small>
                  ) : clip ? (
                    <label className="share-clip">
                      <video
                        src={clip.src}
                        muted
                        loop
                        playsInline
                        autoPlay={
                          !matchMedia("(prefers-reduced-motion: reduce)")
                            .matches
                        }
                      />
                      <span>
                        <input
                          type="checkbox"
                          checked={moving}
                          onChange={(e) => setMoving(e.target.checked)}
                        />{" "}
                        Share these six silent seconds
                      </span>
                    </label>
                  ) : (
                    <small>
                      Export the video this style came from, or add a video to
                      the style, to show it in motion.
                    </small>
                  )}
                </fieldset>
                {pictures.length > 0 && (
                  <fieldset>
                    <legend>
                      Pictures{" "}
                      <small>
                        {images.length} of up to {maxImages}
                      </small>
                    </legend>
                    <div className="share-pictures">
                      {pictures.map((media, i) => (
                        <label key={media}>
                          <img
                            alt=""
                            src={`chop://styles/${style.id}/${media}`}
                          />
                          <input
                            type="checkbox"
                            aria-label={"Share picture " + (i + 1)}
                            checked={images.includes(media)}
                            disabled={
                              !images.includes(media) &&
                              images.length >= maxImages
                            }
                            onChange={(e) =>
                              setImages(
                                pictures.filter((m) =>
                                  m === media
                                    ? e.target.checked
                                    : images.includes(m)
                                )
                              )
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                {links.length > 0 && (
                  <fieldset>
                    <legend>Links</legend>
                    {links.map((href) => (
                      <div className="style-source" key={href}>
                        <Icon icon={Link01Icon} size={16} />
                        <span title={href}>{href}</span>
                        <button
                          type="button"
                          aria-label={"Leave out " + href}
                          onClick={() =>
                            setLinks(links.filter((l) => l !== href))
                          }
                        >
                          <Icon icon={Cancel01Icon} size={14} />
                        </button>
                      </div>
                    ))}
                  </fieldset>
                )}
                {others.length > 0 && (
                  <small>
                    {others.length === 1
                      ? "1 other file in this style isn’t shared."
                      : `${others.length} other files in this style aren’t shared.`}
                  </small>
                )}
                <label className="share-agree">
                  <input
                    type="checkbox"
                    required
                    checked={agreed}
                    onChange={(e) => agree(e.target.checked)}
                  />
                  <span>
                    I made this or have the right to share it. Anyone may use
                    and change it, also in work they sell.
                  </span>
                </label>
              </div>
              {(problem || offline) && (
                <small role="alert">{problem || offline}</small>
              )}
              <div className="row">
                <button type="button" disabled={busy} onClick={close}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pill"
                  disabled={busy || clip === undefined}
                >
                  {busy ? "Sending…" : "Send for review"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </WorkspacePage>
  )
}
