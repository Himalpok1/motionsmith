import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  ClapperboardIcon,
  Delete02Icon,
  PlayIcon,
  StopIcon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import type { MenuItem, Scene, StoryboardState, Voice } from "./library"
import type { Storyboard } from "./library"
import { StylePicker } from "./StylePicker"
import { StylePreview } from "./StylePreview"
import { samples, type Style } from "./prompt"
import { kindInfo, kindOf, stylesFor } from "./style-kinds"
import { WorkspacePage } from "./WorkspacePage"
import "./storyboard.css"

const problem = (e: unknown) =>
  String(e).split("Error: ").at(-1) || "Something went wrong. Try again."
const clock = (seconds: number) => {
  const whole = Math.round(seconds)
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0")
}
// How many shots, effects and formats one scene can name.
const maxUse = 4
// Agents write the names, so capitals may differ.
const findStyle = (list: Style[], name = "") =>
  list.find((s) => s.name.toLowerCase() === name.toLowerCase())
const styleTitle = (name: string) =>
  findStyle(samples, name)?.displayName || name
// Every look the scenes are drawn in, the main one first. An empty name is a
// main look that the agent still has to choose.
const looksIn = ({ look, scenes }: Storyboard) =>
  [...new Set(scenes.map((s) => s.look || look))].sort(
    (a, b) => Number(b === look) - Number(a === look)
  )
const noVoice = (id: string) => /^(none|off|no)$/i.test(id)

let voiceList: Promise<Voice[]> | undefined
const voicesChanged = "voiceschange"
function useVoices() {
  const [voices, setVoices] = useState<Voice[]>([])
  const load = useCallback(() => {
    voiceList = window.chop.voices().catch(() => [])
    void voiceList.then(setVoices)
  }, [])
  useEffect(() => {
    if (voiceList) void voiceList.then(setVoices)
    else load()
    // Someone may have just added a better voice in System Settings.
    window.addEventListener("focus", load)
    window.addEventListener(voicesChanged, load)
    return () => {
      window.removeEventListener("focus", load)
      window.removeEventListener(voicesChanged, load)
    }
  }, [load])
  return voices
}
// The download goes on when the storyboard is closed, so it lives out here.
let download: { percent?: number; error?: string } = {}
const watching = new Set<() => void>()
function setDownload(next: typeof download) {
  download = next
  watching.forEach((f) => f())
}
const watchDownload = (f: () => void) => {
  watching.add(f)
  return () => void watching.delete(f)
}
async function downloadVoices() {
  if (download.percent !== undefined) return false
  setDownload({ percent: 0 })
  try {
    const done = await window.chop.downloadVoices((percent) =>
      setDownload({ percent })
    )
    setDownload({})
    if (done) window.dispatchEvent(new Event(voicesChanged))
    return done
  } catch (e) {
    setDownload({ error: problem(e) })
    return false
  }
}
const firstVoice = "kokoro/af_heart"
function currentVoice(id: string, voices: Voice[]) {
  const key = id.toLowerCase()
  return (
    voices.find((v) => v.id.toLowerCase() === key) ??
    voices.find((v) => v.name.toLowerCase() === key) ??
    (id ? undefined : voices.find((v) => !v.source))
  )
}
const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(undefined, { type: "language" }).of(code)!
  } catch {
    return code
  }
}
// Apple's licence covers personal, non-commercial use and rules out sharing.
const personal = (id: string, voices: Voice[]) => {
  const voice = noVoice(id) ? undefined : currentVoice(id, voices)
  return !!voice && !voice.source && !voice.engine
}
const voiceLabel = (id: string, voices: Voice[]) =>
  noVoice(id)
    ? "No voice"
    : (currentVoice(id, voices)?.name ??
      (id.split(/[/#]/).at(-1) || "Default voice"))

// The menu opens with the voices for this Mac's language.
function voiceMenu(id: string, voices: Voice[]): MenuItem[] {
  const chosen = noVoice(id) ? undefined : currentVoice(id, voices)
  const mac = voices.filter((v) => !v.source && !v.engine)
  const kokoro = voices.filter((v) => v.engine)
  const own = mac[0]?.language.split("-")[0]
  const item = (v: Voice, note = true): MenuItem => ({
    id: v.id,
    label: v.name + (v.quality ? " · " + v.quality : ""),
    sublabel: note ? languageName(v.language) : undefined,
    checked: v === chosen,
  })
  const group = (list: Voice[], key: (v: Voice) => string) =>
    [...new Set(list.map(key))].map((name) => ({
      name,
      list: list.filter((v) => key(v) === name),
    }))
  const others = mac.filter((v) => v.language.split("-")[0] !== own)
  return [
    ...(kokoro.length
      ? [
          { label: "Kokoro · Fine to publish", header: true },
          ...group(kokoro, (v) => v.language).map(({ name, list }) => ({
            label: languageName(name),
            children: list.map((v) => item(v, false)),
          })),
        ]
      : [
          {
            id: "kokoro",
            label: "Get voices you can publish…",
            sublabel: "Kokoro · 354 MB · Free",
          },
          { label: "-" },
        ]),
    { label: "On this Mac · Personal videos only", header: true },
    ...mac.filter((v) => v.language.split("-")[0] === own).map((v) => item(v)),
    ...group(
      voices.filter((v) => v.source),
      (v) => v.source!
    ).map(({ name, list }) => ({
      label: name,
      sublabel: list[0].local ? "On your network" : "Sends the script online",
      children: list.map((v) => item(v, false)),
    })),
    ...(others.length
      ? [
          {
            label: "Other languages",
            children: group(others, (v) => languageName(v.language))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map(({ name, list }) => ({
                label: name,
                children: list.map((v) => item(v, false)),
              })),
          },
        ]
      : []),
    { label: "-" },
    { id: "none", label: "No voice", checked: noVoice(id) },
    { label: "-" },
    { id: "more", label: "Add a more natural voice…" },
  ]
}

export type StoryboardControl = ReturnType<typeof useStoryboard>
// The agent writes the storyboard file, so look again whenever a turn ends.
export function useStoryboard(
  id: string | undefined,
  active: boolean,
  build: () => Promise<boolean>
) {
  const [loaded, setLoaded] = useState<{
    id: string
    state: StoryboardState | null
  }>()
  const [open, setOpen] = useState(false)
  const [recording, setRecording] = useState<{
    id: string
    done: number
    total: number
  }>()
  const [error, warn] = useState("")
  const [unsent, setUnsent] = useState("")
  const [hidden, hide] = useState("")
  const [version, reload] = useState(0)
  useEffect(() => {
    if (!id) return
    let live = true
    window.chop.storyboard(id).then(
      (state) => live && setLoaded({ id, state }),
      () => live && setLoaded({ id, state: null })
    )
    return () => {
      live = false
    }
  }, [id, active, version])
  const state = loaded?.id === id ? loaded?.state : undefined
  const set = useCallback(
    (state: StoryboardState) => id && setLoaded({ id, state }),
    [id]
  )
  async function make(key = state?.key) {
    if (!id || !key || active || recording) return
    warn("")
    setRecording({ id, done: 0, total: 0 })
    try {
      const next = await window.chop.recordStoryboard(id, key, (done, total) =>
        setRecording({ id, done, total })
      )
      if (!next) return
      set(next)
      setOpen(false)
      // If the message can't go out, keep the button so it can be tried again.
      setUnsent((await build()) ? "" : id)
    } catch (e) {
      warn(problem(e))
      reload((n) => n + 1)
    } finally {
      setRecording(undefined)
    }
  }
  return {
    id,
    state,
    set,
    open: open && !!state,
    show: setOpen,
    active,
    recording: recording?.id === id ? recording : undefined,
    make,
    stop: () => id && void window.chop.stopSpeech(id),
    error,
    warn,
    reload: () => reload((n) => n + 1),
    waiting:
      !!state &&
      !active &&
      hidden !== state.key &&
      (!state.approved || unsent === id),
    hide: () => state && hide(state.key),
  }
}

function MakeButton({
  board,
  ready = true,
  make,
}: {
  board: StoryboardControl
  ready?: boolean
  make: () => void
}) {
  const { recording } = board
  return recording ? (
    <button className="pill" onClick={board.stop}>
      <i className="spinner" />
      {recording.total
        ? `Recording ${Math.min(recording.done + 1, recording.total)} of ${recording.total}`
        : "Recording…"}
      <span className="stop-recording">Stop</span>
    </button>
  ) : (
    <button
      className="storyboard-make"
      disabled={!ready || board.active}
      onClick={make}
    >
      Make video
    </button>
  )
}

export function StoryboardCard({ board }: { board: StoryboardControl }) {
  // Listing the voices starts a helper, so wait for a storyboard to show.
  return board.state && board.waiting ? (
    <WaitingCard board={board} state={board.state} />
  ) : null
}
function WaitingCard({
  board,
  state,
}: {
  board: StoryboardControl
  state: NonNullable<StoryboardControl["state"]>
}) {
  const voices = useVoices()
  const { scenes, title, voice } = state.board
  const looks = looksIn(state.board).filter(Boolean).map(styleTitle)
  return (
    <section className="storyboard-card" aria-label="Storyboard">
      <div className="storyboard-label">
        <Icon icon={ClapperboardIcon} size={14} />
        <span>Storyboard</span>
        <button
          aria-label="Hide storyboard"
          title="Hide in chat · Still available above"
          onClick={board.hide}
        >
          <Icon icon={Cancel01Icon} size={14} />
        </button>
      </div>
      <button className="storyboard-open" onClick={() => board.show(true)}>
        <b>{title || "Untitled video"}</b>
        <ol>
          {scenes.slice(0, 4).map((scene) => (
            <li key={scene.id}>{scene.say || scene.show}</li>
          ))}
        </ol>
        {scenes.length > 4 && <span>and {scenes.length - 4} more</span>}
      </button>
      <small>
        {[
          scenes.length + (scenes.length === 1 ? " scene" : " scenes"),
          "about " + clock(state.duration),
          looks.length > 3
            ? looks.slice(0, 2).join(", ") +
              ` and ${looks.length - 2} more looks`
            : looks.join(", "),
          scenes.some((s) => s.say)
            ? voiceLabel(voice, voices) +
              (personal(voice, voices) ? " (personal use only)" : "")
            : "No voice",
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {board.error && <small role="alert">{board.error}</small>}
      <div className="row">
        <button className="pill" onClick={() => board.show(true)}>
          Review
        </button>
        <MakeButton board={board} make={() => void board.make()} />
      </div>
    </section>
  )
}

const shapes = [
  { label: "Landscape 16:9", width: 1920, height: 1080 },
  { label: "Vertical 9:16", width: 1080, height: 1920 },
  { label: "Portrait 4:5", width: 1080, height: 1350 },
  { label: "Square 1:1", width: 1080, height: 1080 },
]
const speeds = [
  { label: "Slow", value: 0.85 },
  { label: "Normal", value: 1 },
  { label: "Fast", value: 1.15 },
]

// One sound at a time. Leaving the page stops it.
function useSample(warn: (text: string) => void) {
  const [playing, setPlaying] = useState("")
  const audio = useRef<HTMLAudioElement>(null)
  const turn = useRef(0)
  const stop = useCallback(() => {
    turn.current++
    if (audio.current) {
      audio.current.pause()
      URL.revokeObjectURL(audio.current.src)
      audio.current = null
    }
    setPlaying("")
  }, [])
  useEffect(() => stop, [stop])
  async function play(key: string, voice: string, speed: number, text: string) {
    const same = playing === key
    stop()
    if (same) return
    const mine = turn.current
    setPlaying(key)
    warn("")
    try {
      const sound = await window.chop.voiceSample(voice, speed, text)
      if (turn.current !== mine) return
      const player = new Audio(
        URL.createObjectURL(new Blob([sound], { type: "audio/wav" }))
      )
      audio.current = player
      player.onended = stop
      await player.play()
    } catch (e) {
      if (turn.current !== mine) return
      warn(problem(e))
      stop()
    }
  }
  return { playing, play, stop }
}

// How one scene is made: its look, then the shots and effects in it.
function SceneStyle({
  scene,
  number,
  main,
  looks,
  pieces,
  locked,
  choose,
  remove,
}: {
  scene: Scene
  number: number
  main?: Style
  looks: Style[]
  pieces: Style[]
  locked: boolean
  choose: (kind: "look" | "use") => void
  remove: (name: string) => void
}) {
  const own = findStyle(looks, scene.look)
  const picture = scene.look ? own : main
  const { use = [] } = scene
  return (
    <div
      className="scene-style"
      role="group"
      aria-label={"Style of scene " + number}
    >
      <span>Style</span>
      <div>
        <button
          type="button"
          className="scene-look"
          data-own={scene.look ? "" : undefined}
          aria-label={
            "Look of scene " +
            number +
            ": " +
            (scene.look ? own?.displayName || scene.look : "same as the video")
          }
          aria-haspopup="dialog"
          title={own?.summary || "Give this scene its own look"}
          disabled={locked}
          onClick={() => choose("look")}
        >
          {picture && <StylePreview style={picture} compact />}
          {scene.look ? own?.displayName || scene.look : "Main look"}
          <Icon icon={ArrowDown01Icon} size={12} />
        </button>
        {use.map((name) => {
          const style = findStyle(pieces, name)
          const title = style?.displayName || name
          return (
            <span
              key={name}
              className="scene-piece"
              title={style && kindInfo(style).one + " · " + style.summary}
            >
              {style && <StylePreview style={style} compact />}
              {title}
              <button
                type="button"
                aria-label={`Remove ${title} from scene ${number}`}
                title="Remove"
                disabled={locked}
                onClick={() => remove(name)}
              >
                <Icon icon={Cancel01Icon} size={11} strokeWidth={2} />
              </button>
            </span>
          )
        })}
        {use.length < maxUse && (
          <button
            type="button"
            className="scene-add"
            aria-label={"Add a shot or effect to scene " + number}
            aria-haspopup="dialog"
            title="Add a shot, an effect or part of a format"
            disabled={locked}
            onClick={() => choose("use")}
          >
            <Icon icon={Add01Icon} size={12} strokeWidth={2} />
            {!use.length && "Shot or effect"}
          </button>
        )}
      </div>
    </div>
  )
}

export function StoryboardPage({
  board,
  project,
}: {
  board: StoryboardControl
  project: string
}) {
  const id = board.id!
  const voices = useVoices()
  const [draft, setDraft] = useState<Storyboard>(() => board.state!.board)
  const [seconds, setSeconds] = useState(board.state!.seconds)
  const [length, setLength] = useState(board.state!.duration)
  const key = useRef(board.state!.key)
  const latest = useRef(draft)
  const timer = useRef(0)
  const saving = useRef<Promise<boolean>>(Promise.resolve(true))
  const dirty = useRef(false)
  const list = useRef<HTMLOListElement>(null)
  const { warn, set, reload } = board
  const sample = useSample(warn)
  const getting = useSyncExternalStore(watchDownload, () => download)
  const locked = board.active || !!board.recording

  // Save shortly after typing stops, one write at a time.
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    saving.current = saving.current.then(async () => {
      if (!dirty.current) return true
      dirty.current = false
      try {
        const next = await window.chop.saveStoryboard(
          id,
          latest.current,
          key.current
        )
        key.current = next.key
        setSeconds(next.seconds)
        setLength(next.duration)
        set(next)
        return true
      } catch (e) {
        dirty.current = true
        warn(problem(e))
        return false
      }
    })
    return saving.current
  }, [id, set, warn])
  useEffect(
    () => () => {
      void flush()
    },
    [flush]
  )
  function change(next: Partial<Storyboard>) {
    latest.current = { ...latest.current, ...next }
    setDraft(latest.current)
    dirty.current = true
    warn("")
    clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 400)
  }
  const edit = (index: number, next: Partial<Scene>) =>
    change({
      scenes: latest.current.scenes.map((s, i) =>
        i === index ? { ...s, ...next } : s
      ),
    })
  function move(index: number, by: number) {
    const scenes = [...latest.current.scenes]
    scenes.splice(index + by, 0, ...scenes.splice(index, 1))
    change({ scenes })
  }
  function add() {
    const names = new Set(latest.current.scenes.map((s) => s.id))
    let n = latest.current.scenes.length + 1
    while (names.has("scene-" + n)) n++
    change({
      scenes: [
        ...latest.current.scenes,
        { id: "scene-" + n, say: "", show: "", seconds: 3 },
      ],
    })
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLTextAreaElement>("li:last-child textarea")
        ?.focus()
    )
  }
  async function pickVoice() {
    const choice = await window.chop.menu(voiceMenu(draft.voice, voices))
    if (!choice) return
    if (choice === "more") return void window.chop.voiceSettings()
    if (choice === "kokoro") return void getVoices()
    sample.stop()
    if (!noVoice(choice)) localStorage.setItem("voice", choice)
    change({ voice: choice })
  }
  // Whoever asks for these voices wants to use one.
  const shown = useRef(true)
  useEffect(() => {
    shown.current = true
    return () => void (shown.current = false)
  }, [])
  async function getVoices() {
    const before = latest.current.voice
    if (!(await downloadVoices())) return
    localStorage.setItem("voice", firstVoice)
    if (shown.current && latest.current.voice === before)
      change({ voice: firstVoice })
  }
  async function make() {
    sample.stop()
    if (await flush()) await board.make(key.current)
  }
  const blank = draft.scenes.findIndex((s) => !s.say.trim() && !s.show.trim())
  const spoken = !noVoice(draft.voice)
  const speech = draft.scenes.find((s) => s.say)?.say
  const looks = stylesFor(project).filter((s) =>
    ["looks", "mine"].includes(kindOf(s))
  )
  const look = findStyle(looks, draft.look)
  const pieces = stylesFor(project).filter((s) =>
    ["formats", "shots", "effects"].includes(kindOf(s))
  )
  const mix = looksIn(draft).length
  const lookButton = useRef<HTMLButtonElement>(null)
  // A button that disappears hands the keyboard to the next one in its row.
  const keepFocus = (index: number, at: number) =>
    requestAnimationFrame(() => {
      const row = list.current?.children[index]?.querySelector(".scene-style")
      const buttons = row?.querySelectorAll<HTMLElement>("button")
      buttons?.[Math.min(at, buttons.length - 1)]?.focus()
    })
  // The look of the video, or the look or the shots of one scene.
  const [choosing, choose] = useState<{
    kind: "look" | "use"
    scene?: string
  }>()
  const chosenFor = draft.scenes.findIndex((s) => s.id === choosing?.scene)
  const starts = seconds.map((_, i) =>
    seconds.slice(0, i).reduce((a, b) => a + b, 0)
  )
  return (
    <WorkspacePage close={() => board.show(false)}>
      <div
        className="stylebook reference-view storyboard"
        role="region"
        aria-label="Storyboard"
      >
        <div>
          <div className="row storyboard-heading">
            <input
              className="storyboard-title"
              aria-label="Title"
              placeholder="Untitled video"
              value={draft.title}
              disabled={locked}
              onChange={(e) => change({ title: e.target.value })}
            />
            <button className="pill" onClick={() => board.show(false)}>
              Done
            </button>
            <MakeButton
              board={board}
              ready={!!draft.scenes.length && blank < 0}
              make={() => void make()}
            />
          </div>
          <div className="reference-body scroll-fade">
            <fieldset className="storyboard-options" disabled={locked}>
              <label>
                Voice
                <span className="voice-choice">
                  <button
                    type="button"
                    className="preview-choice"
                    aria-haspopup="menu"
                    onClick={() => void pickVoice()}
                  >
                    <span>{voiceLabel(draft.voice, voices)}</span>
                    <Icon icon={ArrowDown01Icon} size={14} />
                  </button>
                  <button
                    type="button"
                    className="hear-line"
                    aria-label={
                      sample.playing === "voice" ? "Stop" : "Hear this voice"
                    }
                    title="Hear this voice"
                    disabled={!spoken}
                    onClick={() =>
                      void sample.play(
                        "voice",
                        draft.voice,
                        draft.speed,
                        speech || "This is how your video will sound."
                      )
                    }
                  >
                    <Icon
                      icon={sample.playing === "voice" ? StopIcon : PlayIcon}
                      size={15}
                    />
                  </button>
                </span>
              </label>
              <label>
                Speed
                <select
                  className="preview-choice"
                  value={draft.speed}
                  onChange={(e) => change({ speed: Number(e.target.value) })}
                >
                  {!speeds.some((s) => s.value === draft.speed) && (
                    <option value={draft.speed}>{draft.speed}×</option>
                  )}
                  {speeds.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Shape
                <select
                  className="preview-choice"
                  value={draft.width + "x" + draft.height}
                  onChange={(e) => {
                    const [width, height] = e.target.value
                      .split("x")
                      .map(Number)
                    change({ width, height })
                  }}
                >
                  {!shapes.some(
                    (s) => s.width === draft.width && s.height === draft.height
                  ) && (
                    <option value={draft.width + "x" + draft.height}>
                      {draft.width} × {draft.height}
                    </option>
                  )}
                  {shapes.map((s) => (
                    <option key={s.label} value={s.width + "x" + s.height}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Main look
                <button
                  ref={lookButton}
                  type="button"
                  className="preview-choice look-choice"
                  aria-haspopup="dialog"
                  onClick={() => choose({ kind: "look" })}
                >
                  {look && <StylePreview style={look} compact />}
                  <span>
                    {look?.displayName || draft.look || "Agent chooses"}
                  </span>
                  <Icon icon={ArrowDown01Icon} size={14} />
                </button>
              </label>
            </fieldset>
            {choosing && chosenFor >= 0 && (
              <StylePicker
                key={choosing.kind}
                title={
                  (choosing.kind === "look"
                    ? "Choose a look for scene "
                    : "Add to scene ") +
                  (chosenFor + 1)
                }
                styles={choosing.kind === "look" ? looks : pieces}
                start={choosing.kind === "look" ? "looks" : "shots"}
                about={{
                  formats:
                    "Recipes for whole videos. This scene borrows the way one does its job.",
                }}
                current={
                  choosing.kind === "look"
                    ? draft.scenes[chosenFor].look || draft.look
                    : undefined
                }
                none={
                  choosing.kind === "look"
                    ? {
                        label: "Same as the main look",
                        pick: () => edit(chosenFor, { look: undefined }),
                      }
                    : undefined
                }
                onPick={({ name }) => {
                  const { use = [] } = draft.scenes[chosenFor]
                  edit(
                    chosenFor,
                    choosing.kind === "look"
                      ? { look: name === draft.look ? undefined : name }
                      : { use: [...new Set([...use, name])] }
                  )
                  if (choosing.kind === "use" && use.length + 1 >= maxUse)
                    keepFocus(chosenFor, maxUse)
                }}
                close={() => choose(undefined)}
              />
            )}
            {choosing && !choosing.scene && (
              <StylePicker
                title="Choose a look"
                styles={looks}
                current={draft.look}
                none={{
                  label: "Let the agent choose",
                  pick: () => change({ look: "" }),
                }}
                onPick={({ name }) =>
                  // Scenes in this look now follow it, as they will in the file.
                  change({
                    look: name,
                    scenes: draft.scenes.map((s) =>
                      s.look === name ? { ...s, look: undefined } : s
                    ),
                  })
                }
                close={() => choose(undefined)}
              />
            )}
            <small className="storyboard-length" role="status">
              {board.error ||
                (blank >= 0
                  ? `Scene ${blank + 1} is empty. Write what is said or shown, or remove it.`
                  : `${draft.scenes.length} ${draft.scenes.length === 1 ? "scene" : "scenes"} · ${board.state?.approved ? "" : "about "}${clock(length)}${mix > 1 ? ` · ${mix} looks` : ""}`)}
              {!board.error && blank < 0 && mix > 1 && (
                <button
                  disabled={locked}
                  title="Draw every scene in the main look"
                  onClick={() => {
                    lookButton.current?.focus()
                    change({
                      scenes: draft.scenes.map((s) => ({
                        ...s,
                        look: undefined,
                      })),
                    })
                  }}
                >
                  Use one look
                </button>
              )}
              {board.error && (
                <button
                  onClick={() => {
                    dirty.current = false
                    warn("")
                    reload()
                    board.show(false)
                  }}
                >
                  Load the latest
                </button>
              )}
            </small>
            {speech && personal(draft.voice, voices) && (
              <small className="storyboard-length">
                {getting.percent !== undefined ? (
                  <>
                    Downloading Kokoro’s voices, {getting.percent}%
                    <button
                      onClick={() => void window.chop.stopVoiceDownload()}
                    >
                      Stop
                    </button>
                  </>
                ) : (
                  <>
                    {getting.error ??
                      "Apple allows the Mac’s voices for personal videos only."}
                    {voices.some((v) => v.engine) ? (
                      " To publish this one, choose one of Kokoro’s."
                    ) : (
                      <button
                        disabled={locked}
                        onClick={() => void getVoices()}
                      >
                        {getting.error
                          ? "Try again"
                          : "Get free voices you can publish (354 MB)"}
                      </button>
                    )}
                  </>
                )}
              </small>
            )}
            <ol className="scenes" ref={list}>
              {draft.scenes.map((scene, i) => (
                <li key={scene.id}>
                  <div className="scene-side">
                    <b>{i + 1}</b>
                    <small title="When this scene starts">
                      {clock(starts[i] ?? 0)}
                    </small>
                  </div>
                  <div className="scene-text">
                    <label>
                      {spoken ? "Says" : "Words"}
                      <textarea
                        rows={1}
                        value={scene.say}
                        disabled={locked}
                        placeholder={
                          spoken
                            ? "Nothing is said in this scene"
                            : "No words in this scene"
                        }
                        onChange={(e) => edit(i, { say: e.target.value })}
                      />
                    </label>
                    <label>
                      Shows
                      <textarea
                        rows={1}
                        value={scene.show}
                        disabled={locked}
                        placeholder="What the viewer sees"
                        onChange={(e) => edit(i, { show: e.target.value })}
                      />
                    </label>
                    <SceneStyle
                      scene={scene}
                      number={i + 1}
                      main={look}
                      looks={looks}
                      pieces={pieces}
                      locked={locked}
                      choose={(kind) => choose({ kind, scene: scene.id })}
                      remove={(name) => {
                        edit(i, { use: scene.use?.filter((n) => n !== name) })
                        // The look comes first in the row.
                        keepFocus(i, 1 + (scene.use?.indexOf(name) ?? 0))
                      }}
                    />
                  </div>
                  <div className="scene-actions">
                    {spoken && scene.say.trim() ? (
                      <button
                        className="hear-line"
                        aria-label={
                          sample.playing === scene.id
                            ? "Stop"
                            : "Hear scene " + (i + 1)
                        }
                        title="Hear this line"
                        disabled={locked}
                        onClick={() =>
                          void sample.play(
                            scene.id,
                            draft.voice,
                            draft.speed,
                            scene.say
                          )
                        }
                      >
                        <Icon
                          icon={
                            sample.playing === scene.id ? StopIcon : PlayIcon
                          }
                          size={15}
                        />
                      </button>
                    ) : (
                      <label className="scene-seconds" title="Seconds">
                        <input
                          type="number"
                          aria-label={"Seconds for scene " + (i + 1)}
                          min={0.5}
                          max={600}
                          step={0.5}
                          disabled={locked}
                          value={
                            scene.seconds ??
                            (scene.say.trim() && seconds[i]
                              ? Number(seconds[i].toFixed(1))
                              : 3)
                          }
                          onChange={(e) =>
                            edit(i, { seconds: Number(e.target.value) })
                          }
                        />
                        s
                      </label>
                    )}
                    <button
                      aria-label={"Move scene " + (i + 1) + " up"}
                      title="Move up"
                      disabled={locked || i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <Icon icon={ArrowUp01Icon} size={15} />
                    </button>
                    <button
                      aria-label={"Move scene " + (i + 1) + " down"}
                      title="Move down"
                      disabled={locked || i === draft.scenes.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <Icon icon={ArrowDown01Icon} size={15} />
                    </button>
                    <button
                      aria-label={"Remove scene " + (i + 1)}
                      title="Remove scene"
                      disabled={locked}
                      onClick={() =>
                        change({
                          scenes: draft.scenes.filter((s) => s !== scene),
                        })
                      }
                    >
                      <Icon icon={Delete02Icon} size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <button className="pill add-scene" disabled={locked} onClick={add}>
              <Icon icon={Add01Icon} size={14} /> Add scene
            </button>
          </div>
        </div>
      </div>
    </WorkspacePage>
  )
}
