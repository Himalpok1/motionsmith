import { useCallback, useEffect, useRef, useState } from "react"
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  ClapperboardIcon,
  Delete02Icon,
  PlayIcon,
  RefreshIcon,
  StopIcon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import type { Scene, StoryboardState, Voice } from "./library"
import type { Storyboard } from "./library"
import { StylePicker } from "./StylePicker"
import { StylePreview } from "./StylePreview"
import { samples, type Style } from "./prompt"
import { kindInfo, kindOf, stylesFor } from "./style-kinds"
import {
  currentVoice,
  deliveries,
  downloadVoices,
  noVoice,
  personal,
  problemOf as problem,
  speeds,
  titled,
  useDownloads,
  useSample,
  useVoices,
  voiceLabel,
  voiceMenu,
  actors,
  voiceHome,
} from "./voices"
import { WorkspacePage } from "./WorkspacePage"
import "./storyboard.css"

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
const pauses = [
  { label: "None", value: 0.1 },
  { label: "Short", value: 0.35 },
  { label: "Normal", value: 0.65 },
  { label: "Long", value: 1.2 },
  { label: "Very long", value: 2 },
]
const volumes = [1, 0.85, 0.7, 0.5, 0.3]

// Who says one scene, and how.
function SceneVoice({
  scene,
  number,
  board,
  voices,
  locked,
  change,
}: {
  scene: Scene
  number: number
  board: Storyboard
  voices: Voice[]
  locked: boolean
  change: (next: Partial<Scene>) => void
}) {
  const voice = currentVoice(scene.voice ?? board.voice, voices)
  const main = voiceLabel(board.voice, voices)
  async function pick() {
    const choice = await window.chop.menu(
      voiceMenu(scene.voice, voices, {
        silent: false,
        main: `Main voice (${main})`,
      }).filter((item) => !["manage", "kokoro"].includes(item.id ?? ""))
    )
    if (!choice) return
    change({ voice: choice === "main" ? undefined : choice, take: undefined })
  }
  async function direct() {
    const choice = await window.chop.menu([
      {
        id: "main",
        label: `Same as the video (${titled(board.delivery || "natural")})`,
        checked: !scene.delivery,
      },
      { label: "-" },
      ...deliveries.map((id) => ({
        id,
        label: titled(id),
        checked: id === scene.delivery,
      })),
    ])
    if (choice) change({ delivery: choice === "main" ? undefined : choice })
  }
  return (
    <div
      className="scene-style scene-voice"
      role="group"
      aria-label={"Voice of scene " + number}
    >
      <span>Voice</span>
      <div>
        <button
          type="button"
          className="scene-look"
          data-own={scene.voice ? "" : undefined}
          aria-label={
            `Voice of scene ${number}: ` +
            (scene.voice
              ? voiceLabel(scene.voice, voices)
              : "same as the video")
          }
          aria-haspopup="menu"
          title="Give this scene its own voice"
          disabled={locked}
          onClick={() => void pick()}
        >
          {scene.voice ? voiceLabel(scene.voice, voices) : "Main voice"}
          <Icon icon={ArrowDown01Icon} size={12} />
        </button>
        {voice?.delivery && (
          <button
            type="button"
            className="scene-look"
            data-own={scene.delivery ? "" : undefined}
            aria-label={
              `Delivery of scene ${number}: ` +
              (scene.delivery || "same as the video")
            }
            aria-haspopup="menu"
            title="Choose how this line is said"
            disabled={locked}
            onClick={() => void direct()}
          >
            {scene.delivery ? titled(scene.delivery) : "Main delivery"}
            <Icon icon={ArrowDown01Icon} size={12} />
          </button>
        )}
        {voice?.varies && (
          <button
            type="button"
            className="scene-add"
            aria-label={"Another take of scene " + number}
            title={
              voice.source
                ? "Say this line again a little differently. The service charges for each take."
                : "Say this line again a little differently"
            }
            disabled={locked}
            onClick={() => change({ take: ((scene.take ?? 0) + 1) % 100 })}
          >
            <Icon icon={RefreshIcon} size={12} strokeWidth={2} />
            {scene.take ? "Take " + (scene.take + 1) : "Another take"}
          </button>
        )}
      </div>
    </div>
  )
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
  openAudio,
}: {
  board: StoryboardControl
  project: string
  openAudio: () => void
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
  const getting = useDownloads().kokoro ?? {}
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
    if (choice === "manage") return openAudio()
    if (choice === "kokoro") return void getVoices()
    sample.stop()
    // Scenes with this voice now follow it, as they will in the file.
    change({
      voice: choice,
      scenes: latest.current.scenes.map((s) =>
        s.voice === choice ? { ...s, voice: undefined } : s
      ),
    })
  }
  // Only voices that can act, for a video that has directions.
  async function pickActor() {
    const choice = await window.chop.menu(
      voiceMenu(undefined, actors(voices), { silent: false }).filter(
        (item) => item.children && item.sublabel
      )
    )
    if (!choice) return
    sample.stop()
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
    if (!(await downloadVoices("kokoro"))) return
    if (shown.current && latest.current.voice === before)
      change({ voice: "kokoro/af_heart" })
  }
  async function make() {
    sample.stop()
    if (await flush()) await board.make(key.current)
  }
  const blank = draft.scenes.findIndex((s) => !s.say.trim() && !s.show.trim())
  const spoken = !noVoice(draft.voice)
  const voice = spoken ? currentVoice(draft.voice, voices) : undefined
  // Any voice in the video that takes directions can use the main delivery.
  const directed = [draft.voice, ...draft.scenes.map((s) => s.voice)].some(
    (id) => id !== undefined && currentVoice(id, voices)?.delivery
  )
  // A voice that was told how to say its lines, and can't.
  const plain = !spoken
    ? undefined
    : draft.scenes
        .filter(
          (s) =>
            s.say.trim() &&
            (s.direction || s.delivery || draft.direction || draft.delivery)
        )
        .map((s) => s.voice ?? draft.voice)
        .find((id) => {
          const own = currentVoice(id, voices)
          return own && !own.delivery
        })
  const [spelling, spell] = useState(false)
  const words = draft.pronunciation ?? []
  const known = words.filter((w) => w.word && w.say).length
  const spelled = known
    ? known + (known === 1 ? " word" : " words")
    : "As written"
  const spellWord = (index: number, next?: Partial<(typeof words)[number]>) =>
    change({
      pronunciation: words.flatMap((w, i) =>
        i !== index ? [w] : next ? [{ ...w, ...next }] : []
      ),
    })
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
      const row = list.current?.children[index]?.querySelector(
        ".scene-style:not(.scene-voice)"
      )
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
                    <span>
                      {voiceLabel(draft.voice, voices)}
                      {voice && <small> · {voiceHome(voice)}</small>}
                    </span>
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
                      void sample.say(
                        "voice",
                        draft.voice,
                        draft.speed,
                        "This is how your video will sound.",
                        {
                          delivery: draft.delivery,
                          direction: draft.direction,
                          volume: draft.volume,
                        }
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
              {spoken && speech && (
                <>
                  <label
                    title={
                      directed
                        ? undefined
                        : "This voice has one delivery. Cloud voices such as ElevenLabs, Gemini and Cartesia can act."
                    }
                  >
                    Delivery
                    <select
                      className="preview-choice"
                      value={directed ? (draft.delivery ?? "") : ""}
                      disabled={!directed}
                      onChange={(e) =>
                        change({ delivery: e.target.value || undefined })
                      }
                    >
                      <option value="">Natural</option>
                      {deliveries.map((name) => (
                        <option key={name} value={name}>
                          {titled(name)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Pauses
                    <select
                      className="preview-choice"
                      title="Quiet between two scenes"
                      value={draft.pause ?? 0.65}
                      onChange={(e) => {
                        const pause = Number(e.target.value)
                        change({ pause: pause === 0.65 ? undefined : pause })
                      }}
                    >
                      {!pauses.some(
                        (p) => p.value === (draft.pause ?? 0.65)
                      ) && <option value={draft.pause}>{draft.pause} s</option>}
                      {pauses.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Voice volume
                    <select
                      className="preview-choice"
                      value={draft.volume ?? 1}
                      onChange={(e) => {
                        const volume = Number(e.target.value)
                        change({ volume: volume === 1 ? undefined : volume })
                      }}
                    >
                      {!volumes.includes(draft.volume ?? 1) && (
                        <option value={draft.volume}>
                          {Math.round(draft.volume! * 100)}%
                        </option>
                      )}
                      {volumes.map((n) => (
                        <option key={n} value={n}>
                          {Math.round(n * 100)}%
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Pronunciation
                    <button
                      type="button"
                      className="preview-choice"
                      aria-expanded={spelling}
                      aria-label={"Pronunciation: " + spelled}
                      title="Say names and brands the right way"
                      onClick={() => {
                        if (!spelling && !words.length)
                          change({ pronunciation: [{ word: "", say: "" }] })
                        spell(!spelling)
                      }}
                    >
                      <span>{spelled}</span>
                      <Icon icon={ArrowDown01Icon} size={14} />
                    </button>
                  </label>
                </>
              )}
            </fieldset>
            {spelling && spoken && speech && (
              <fieldset
                className="spellings"
                aria-label="Pronunciation"
                disabled={locked}
              >
                <small>
                  Write a name as it sounds. Words on screen keep their
                  spelling.
                </small>
                {words.map((w, i) => (
                  <div key={i}>
                    <input
                      aria-label={"Word " + (i + 1)}
                      placeholder="Kyiv"
                      maxLength={60}
                      value={w.word}
                      onChange={(e) => spellWord(i, { word: e.target.value })}
                    />
                    <span>sounds like</span>
                    <input
                      aria-label={"Sound of word " + (i + 1)}
                      placeholder="Keev"
                      maxLength={120}
                      value={w.say}
                      onChange={(e) => spellWord(i, { say: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={"Remove word " + (i + 1)}
                      title="Remove"
                      onClick={() => spellWord(i)}
                    >
                      <Icon icon={Cancel01Icon} size={14} />
                    </button>
                  </div>
                ))}
                {words.length < 50 && (
                  <button
                    type="button"
                    className="scene-add"
                    onClick={() =>
                      change({
                        pronunciation: [...words, { word: "", say: "" }],
                      })
                    }
                  >
                    <Icon icon={Add01Icon} size={12} strokeWidth={2} /> Add word
                  </button>
                )}
              </fieldset>
            )}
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
            {plain && speech && (
              <small className="storyboard-length">
                {voiceLabel(plain, voices)} (
                {voiceHome(currentVoice(plain, voices))}) can’t act, so these
                directions change nothing.
                <button
                  disabled={locked}
                  onClick={() =>
                    actors(voices).length ? void pickActor() : openAudio()
                  }
                >
                  {actors(voices).length
                    ? "Choose a voice that can"
                    : "Connect a voice that can"}
                </button>
              </small>
            )}
            {voice?.cloud && (
              <small className="storyboard-length">
                {voice.source} reads this on your account. Lines you have heard
                are not recorded again.
              </small>
            )}
            {speech &&
              [draft.voice, ...draft.scenes.map((s) => s.voice)].some(
                (id) => id !== undefined && personal(id, voices)
              ) && (
                <small className="storyboard-length">
                  {getting.percent !== undefined ? (
                    <>
                      Downloading Kokoro’s voices, {getting.percent}%
                      <button
                        onClick={() =>
                          void window.chop.stopVoiceDownload("kokoro")
                        }
                      >
                        Stop
                      </button>
                    </>
                  ) : (
                    <>
                      {getting.error ??
                        "Apple allows the Mac’s voices for personal videos only."}
                      {voices.some((v) => v.engine) ? (
                        " To publish this one, choose a downloaded voice."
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
                    {spoken && scene.say.trim() && (
                      <label>
                        How
                        <textarea
                          rows={1}
                          aria-label="How it is said"
                          value={scene.direction ?? ""}
                          maxLength={200}
                          disabled={locked}
                          placeholder="How to say it, such as whispering, out of breath"
                          onChange={(e) =>
                            edit(i, { direction: e.target.value || undefined })
                          }
                        />
                      </label>
                    )}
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
                    {spoken && scene.say.trim() && (
                      <SceneVoice
                        scene={scene}
                        number={i + 1}
                        board={draft}
                        voices={voices}
                        locked={locked}
                        change={(next) => {
                          sample.stop()
                          edit(i, next)
                        }}
                      />
                    )}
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
                            // What is heard here is what goes in the video.
                            async () =>
                              (await flush())
                                ? window.chop.hearScene(id, scene.id)
                                : undefined,
                            draft.volume
                          )
                        }
                      >
                        <Icon
                          icon={
                            sample.playing === scene.id ? StopIcon : PlayIcon
                          }
                          size={15}
                          className={
                            sample.playing === scene.id && sample.waiting
                              ? "preparing"
                              : undefined
                          }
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
