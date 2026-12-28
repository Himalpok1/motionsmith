import { useCallback, useEffect, useRef, useState } from "react"
import {
  ClapperboardIcon,
  PauseIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import type { Making } from "./library"
import { samples } from "./prompt"
import { StylePreview } from "./StylePreview"
import "./sneak-peek.css"

type Scene = Making["scenes"][number]
const clock = (seconds: number) => {
  const whole = Math.floor(seconds)
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0")
}
const sceneAt = (scenes: Scene[], time: number) =>
  Math.max(
    0,
    scenes.findLastIndex((s) => s.start <= time)
  )
// Plays the finished recordings on the clock of the video.
function useNarration({ scenes, duration }: Making) {
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const at = useRef(0)
  const stop = useCallback(() => setPlaying(false), [])
  const latest = useRef(scenes)
  useEffect(() => {
    latest.current = scenes
  })
  useEffect(() => {
    if (!playing) return
    let sound: HTMLAudioElement | undefined
    let voice: Scene["voice"]
    let last = performance.now()
    let frame = 0
    const step = (now: number) => {
      frame = requestAnimationFrame(step)
      const passed = Math.min(0.25, (now - last) / 1000)
      last = now
      if (sound && voice && !sound.ended) {
        // The recording leads. While it loads, the clock waits for it.
        if (sound.currentTime > 0)
          at.current = Math.max(at.current, voice.start + sound.currentTime)
      } else at.current += passed
      const next = latest.current.find(
        (s) =>
          s.voice &&
          s.voice.src !== voice?.src &&
          s.voice.start <= at.current &&
          at.current < s.voice.start + s.voice.duration - 0.05
      )?.voice
      if (next) {
        sound?.pause()
        voice = next
        const current = new Audio(next.src)
        sound = current
        const offset = at.current - next.start
        if (offset > 0.05) current.currentTime = offset
        const fail = () => {
          if (sound !== current) return
          setFailed(true)
          setPlaying(false)
        }
        current.onerror = fail
        // Pausing before it starts also rejects, and that is no fault.
        current.play().catch((e) => e?.name !== "AbortError" && fail())
      }
      if (at.current >= duration) {
        at.current = 0
        setPlaying(false)
      }
      setTime(at.current)
    }
    frame = requestAnimationFrame(step)
    // The finished scenes may already play in the preview. One at a time.
    const other = (e: MessageEvent) => {
      if (e.data?.type === "time" && e.data.paused === false) stop()
    }
    window.addEventListener("message", other)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("message", other)
      sound?.pause()
    }
  }, [playing, duration, stop])
  return {
    time,
    playing,
    failed,
    toggle: () => {
      setFailed(false)
      setPlaying((on) => !on)
    },
    seek: (to: number) => {
      at.current = to
      setTime(to)
    },
  }
}

// What to look at and listen to while the agents are still drawing.
export function SneakPeek({ id }: { id: string }) {
  const [making, setMaking] = useState<Making | null>(null)
  useEffect(() => {
    let live = true
    let told = false
    const leave = window.chop.onMaking((other, state) => {
      if (other !== id) return
      told = true
      setMaking(state)
    })
    window.chop.making(id).then(
      (state) => live && !told && setMaking(state),
      () => {}
    )
    return () => {
      live = false
      leave()
    }
  }, [id])
  return making?.scenes.length ? <Peek making={making} /> : null
}

function Peek({ making }: { making: Making }) {
  const { scenes, width, height, duration, art } = making
  const { time, playing, failed, toggle, seek } = useNarration(making)
  const [picked, pick] = useState(0)
  const [held, hold] = useState(false)
  const drawn = scenes.filter((s) => s.frame).length
  const hasVoice = scenes.some((s) => s.voice)
  const started = playing || time > 0
  const index = started ? sceneAt(scenes, time) : picked % scenes.length
  const scene = scenes[index]
  // Until someone presses play, it leafs through the scenes by itself: the
  // drawn ones once there are a few, and the plan before that.
  useEffect(() => {
    if (started || held) return
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = setInterval(
      () =>
        pick((old) => {
          for (let n = 1; n <= scenes.length; n++) {
            const next = (old + n) % scenes.length
            if (drawn < 2 || scenes[next].frame) return next
          }
          return old
        }),
      5000
    )
    return () => clearInterval(timer)
  }, [started, held, scenes, drawn])
  const strip = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = strip.current
    const tile = list?.children[index] as HTMLElement | undefined
    // Only the strip moves. The chat stays where the reader left it.
    if (list && tile)
      list.scrollTo({
        left: tile.offsetLeft - (list.clientWidth - tile.offsetWidth) / 2,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      })
  }, [index])
  const look = samples.find(
    (s) => s.name.toLowerCase() === scene.look.toLowerCase()
  )
  const word = started
    ? scene.words.findLastIndex(([, start]) => start <= time)
    : -1
  return (
    <section
      className="sneak-peek"
      aria-label="Sneak peek"
      data-shape={height > width ? "tall" : "wide"}
    >
      <div className="peek-heading">
        <Icon icon={ClapperboardIcon} size={15} />
        <strong>Sneak peek</strong>
        <span role="status">
          {drawn
            ? `${drawn} of ${scenes.length} scenes drawn`
            : hasVoice
              ? "The narration is ready. Pictures come next."
              : "The plan is ready. Pictures come next."}
        </span>
      </div>
      <div className="peek-body">
        <div
          className="peek-stage"
          style={{ aspectRatio: `${width} / ${height}` }}
        >
          {scene.frame ? (
            <img
              key={scene.id}
              src={scene.frame}
              alt={"Scene " + (index + 1) + ", first version"}
            />
          ) : (
            <div className="peek-waiting" key={scene.id}>
              {look && <StylePreview style={look} />}
              <i className="spinner" />
              <span>Scene {index + 1} is still to be drawn</span>
            </div>
          )}
        </div>
        <div className="peek-text">
          <small>
            Scene {index + 1} of {scenes.length}
          </small>
          {scene.say && (
            <blockquote>
              {started && scene.words.length
                ? scene.words.map(([text], i) => (
                    <span
                      key={i}
                      data-state={
                        i === word ? "now" : i < word ? "said" : "next"
                      }
                    >
                      {text}{" "}
                    </span>
                  ))
                : scene.say}
            </blockquote>
          )}
          {scene.show && <div className="peek-show">{scene.show}</div>}
          {hasVoice && (
            <div className="peek-play">
              <button className="pill" onClick={toggle}>
                <Icon icon={playing ? PauseIcon : PlayIcon} size={14} />
                {playing ? "Pause" : started ? "Resume" : "Listen"}
              </button>
              <time>
                {clock(time)} / {clock(duration)}
              </time>
            </div>
          )}
          {failed && (
            <small role="alert">The narration couldn’t be played.</small>
          )}
        </div>
      </div>
      <ol className="peek-strip" ref={strip} aria-label="Scenes">
        {scenes.map((s, i) => (
          <li key={s.id}>
            <button
              aria-label={`Scene ${i + 1}, ${s.frame ? "drawn" : "not drawn yet"}`}
              aria-current={i === index || undefined}
              data-ready={s.frame ? "" : undefined}
              style={{ aspectRatio: `${width} / ${height}` }}
              onClick={() => {
                hold(true)
                pick(i)
                if (started) seek(s.start)
              }}
            >
              {s.frame ? <img src={s.frame} alt="" /> : <span>{i + 1}</span>}
            </button>
          </li>
        ))}
      </ol>
      {art.length > 0 && (
        <div className="peek-art">
          <small>Drawn for this video</small>
          {art.map((a) => (
            <img key={a.src} src={a.src} alt={a.name} title={a.name} />
          ))}
        </div>
      )}
    </section>
  )
}
