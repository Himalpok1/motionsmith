import { useEffect, useRef, useState } from "react"
import {
  ArrowDown01Icon,
  AudioWave01Icon,
  Download04Icon,
  PlayIcon,
  StopIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import type { VoiceModel, VoiceService } from "./library"
import {
  currentVoice,
  deliveries,
  downloadVoices,
  languageName,
  megabytes,
  personal,
  problemOf,
  speeds,
  titled,
  useDownloads,
  useSample,
  useVoices,
  voiceLabel,
  voiceMenu,
  voicesChanged,
  actors,
  voiceHome,
} from "./voices"
import "./audio.css"

const firstLine = "Every great video starts with a voice worth listening to."
// The model that hears when each word is said. Editing by speech uses it too.
const ears = "words"
const wordsSize = 670478772
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
const openLink = (href: string) => void window.chop.openLink(href)

// Where voices come from: models that run on this Mac, services in the cloud,
// and the Mac's own. Any of them can be tried here before a video uses it.
export function AudioLibrary({
  manageConnections,
  close,
}: {
  manageConnections: () => void
  close: () => void
}) {
  const voices = useVoices()
  const downloads = useDownloads()
  const [models, setModels] = useState<VoiceModel[]>([])
  const [hears, setHears] = useState(true)
  const [services, setServices] = useState<VoiceService[]>([])
  const [problem, warn] = useState("")
  const [voice, pick] = useState("")
  const [text, write] = useState(firstLine)
  const [speed, setSpeed] = useState(1)
  const [delivery, direct] = useState("")
  const pane = useRef<HTMLDivElement>(null)
  const sample = useSample(warn)

  // The list of voices changes whenever a model or a service does.
  useEffect(() => {
    let live = true
    Promise.all([window.chop.voiceModels(), window.chop.voiceServices()]).then(
      ([local, cloud]) => {
        if (!live) return
        setModels(local.models)
        setHears(local.hears)
        setServices(cloud)
      },
      (e) => live && warn(problemOf(e))
    )
    return () => {
      live = false
    }
  }, [voices])

  const chosen = currentVoice(voice, voices)
  const usual = currentVoice("", voices)
  async function choose() {
    const choice = await window.chop.menu(
      voiceMenu(voice, voices, { silent: false }).filter(
        (item) => item.id !== "manage"
      )
    )
    if (!choice) return
    if (choice === "kokoro") return void downloadVoices("kokoro")
    sample.stop()
    pick(choice)
  }
  async function run(action: () => Promise<unknown>) {
    warn("")
    try {
      await action()
      voicesChanged()
    } catch (e) {
      warn(problemOf(e))
    }
  }
  // Put a voice in the box at the top and say the line with it.
  function audition(key: string, id: string) {
    pick(id)
    void sample.say(key, id, speed, text.trim() || firstLine)
  }

  return (
    <div
      className="style-browser audio-browser"
      ref={pane}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return
        if (!e.defaultPrevented) close()
      }}
    >
      <div className="style-heading">
        <h1>Audio</h1>
      </div>
      <div className="page-results scroll-fade">
        {problem && (
          <p role="alert" className="audio-problem">
            {problem}
          </p>
        )}
        <section className="audio-try" aria-label="Try a voice">
          <textarea
            aria-label="Text to say"
            rows={2}
            maxLength={600}
            value={text}
            onChange={(e) => write(e.target.value)}
          />
          <div>
            <button
              className="audio-choice"
              aria-label={"Voice: " + voiceLabel(voice, voices)}
              aria-haspopup="menu"
              onClick={() => void choose()}
            >
              <span>{voiceLabel(voice, voices)}</span>
              {chosen && <small>{voiceHome(chosen)}</small>}
              {chosen?.language && (
                <small>{languageName(chosen.language)}</small>
              )}
              <Icon icon={ArrowDown01Icon} size={13} />
            </button>
            <select
              aria-label="Speed"
              className="audio-choice"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {speeds.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            {chosen?.delivery && (
              <select
                aria-label="Delivery"
                className="audio-choice"
                value={delivery}
                onChange={(e) => direct(e.target.value)}
              >
                <option value="">Natural</option>
                {deliveries.map((d) => (
                  <option key={d} value={d}>
                    {titled(d)}
                  </option>
                ))}
              </select>
            )}
            <span className="audio-end">
              {chosen && chosen === usual ? (
                <span className="audio-usual">
                  <Icon icon={Tick02Icon} size={14} strokeWidth={2.2} />
                  Used for new videos
                </span>
              ) : (
                <button
                  className="pill"
                  disabled={!chosen}
                  onClick={() =>
                    void run(() => window.chop.usualVoice(chosen!.id))
                  }
                >
                  Use for new videos
                </button>
              )}
              <button
                className="audio-play"
                disabled={!chosen || !text.trim()}
                onClick={() =>
                  void sample.say("try", voice, speed, text, {
                    delivery: delivery || undefined,
                  })
                }
              >
                {sample.playing === "try" && sample.waiting ? (
                  <i className="spinner" />
                ) : (
                  <Icon
                    icon={sample.playing === "try" ? StopIcon : PlayIcon}
                    size={15}
                  />
                )}
                {sample.playing === "try" ? "Stop" : "Play"}
              </button>
            </span>
          </div>
          {chosen?.cloud && (
            <small>
              {chosen.source} receives this text and charges your account for
              it.
            </small>
          )}
          {personal(voice, voices) && (
            <small>
              Apple allows the Mac’s own voices for personal videos only.
            </small>
          )}
        </section>

        {usual && !usual.delivery && actors(voices).length > 0 && (
          <p className="audio-about" role="note">
            New videos still use {usual.name} from {voiceHome(usual)}, which
            can’t act. For voices with emotion, choose one from{" "}
            {[...new Set(actors(voices).map((v) => v.source))].join(" or ")}{" "}
            above and press <b>Use for new videos</b>.
          </p>
        )}

        <section aria-label="On this Mac">
          <h2 className="section-name">On this Mac</h2>
          <p className="audio-about">
            Free, private and offline. Download a model once, then use it as
            much as you like.
          </p>
          <ul className="audio-list">
            {models.map((m) => (
              <Model
                key={m.id}
                model={m}
                download={downloads[m.id]}
                playing={sample.playing === m.id}
                waiting={sample.waiting}
                play={() => audition(m.id, m.sample)}
                remove={() => {
                  sample.stop()
                  if (voice.startsWith(m.id + "/")) pick("")
                  void run(() => window.chop.removeVoices(m.id))
                }}
              />
            ))}
          </ul>
          {(!hears || downloads[ears]?.percent !== undefined) && (
            <div className="audio-row audio-extra">
              <div>
                <b>Word timing for every voice</b>
                <p>
                  Parakeet listens to each recording, so words on screen appear
                  exactly when they are said. Kokoro and some cloud voices don’t
                  need it. Without it, the times are estimated.{" "}
                  {megabytes(wordsSize)}.
                </p>
                {downloads[ears]?.error && (
                  <small role="alert">{downloads[ears].error}</small>
                )}
              </div>
              <Getting id={ears} name="word timing" size={wordsSize} />
            </div>
          )}
        </section>

        <section aria-label="Cloud services">
          <h2 className="section-name">Cloud services</h2>
          <p className="audio-about">
            Use your own account and API key. A script is only sent when you
            choose one of these voices, and the service charges you for it. Keys
            are encrypted with your Mac’s Keychain.
          </p>
          <ul className="audio-list">
            {services.map((s) => (
              <Service
                key={s.id}
                service={s}
                sample={
                  voices.find((v) => v.cloud === s.id && /^en/.test(v.language))
                    ?.id ?? voices.find((v) => v.cloud === s.id)?.id
                }
                playing={sample.playing === s.id}
                waiting={sample.waiting}
                play={(id) => audition(s.id, id)}
                changed={(next) => {
                  setServices((all) =>
                    all.map((old) => (old.id === next.id ? next : old))
                  )
                  voicesChanged()
                }}
                remove={() => {
                  sample.stop()
                  if (voice.startsWith(s.id + "/")) pick("")
                  void run(() => window.chop.voiceServices("remove", s.id))
                }}
              />
            ))}
          </ul>
        </section>

        <section aria-label="More voices">
          <h2 className="section-name">More voices</h2>
          <ul className="audio-list">
            <li className="audio-row">
              <div>
                <b>This Mac’s own voices</b>
                <p>
                  Ready to use, for personal videos only. macOS has better ones
                  to download in System Settings.
                </p>
              </div>
              <button
                className="pill"
                onClick={() => void window.chop.voiceSettings()}
              >
                Open System Settings
              </button>
            </li>
            <li className="audio-row">
              <div>
                <b>Your own speech server</b>
                <p>
                  Any server or service that speaks the OpenAI format. Add it as
                  a connection and its voices appear in the voice menu.
                </p>
              </div>
              <button className="pill" onClick={manageConnections}>
                Manage connections
              </button>
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}

function Getting({
  id,
  name,
  size,
}: {
  id: string
  name: string
  size: number
}) {
  const { percent, error } = useDownloads()[id] ?? {}
  return percent === undefined ? (
    <button
      className="pill"
      aria-label={`${error ? "Try again: download" : "Download"} ${name}, ${megabytes(size)}`}
      onClick={() => void downloadVoices(id)}
    >
      <Icon icon={Download04Icon} size={14} />
      {error ? "Try again" : "Download"}
    </button>
  ) : (
    <span className="audio-progress">
      <span role="status">
        {/* Checking and unpacking come after the last byte. */}
        {percent < 100 ? percent + "%" : "Finishing…"}
      </span>
      <progress max={100} value={percent} aria-label={"Downloading " + name} />
      <button
        className="pill"
        aria-label={"Stop downloading " + name}
        onClick={() => void window.chop.stopVoiceDownload(id)}
      >
        Stop
      </button>
    </span>
  )
}

// Removing asks once more, in the same place.
function Remove({ name, remove }: { name: string; remove: () => void }) {
  const [asking, ask] = useState(false)
  return asking ? (
    <>
      <button className="audio-quiet" autoFocus onClick={() => ask(false)}>
        Cancel
      </button>
      <button
        className="audio-quiet danger"
        aria-label={"Remove " + name + " now"}
        onClick={() => {
          ask(false)
          remove()
        }}
      >
        Remove
      </button>
    </>
  ) : (
    <button
      className="audio-quiet"
      aria-label={"Remove " + name}
      onClick={() => ask(true)}
    >
      Remove
    </button>
  )
}

function Hear({
  name,
  playing,
  waiting,
  play,
}: {
  name: string
  playing: boolean
  waiting: boolean
  play: () => void
}) {
  return (
    <button
      className="audio-hear"
      aria-label={(playing ? "Stop " : "Hear ") + name}
      title={playing ? "Stop" : "Hear a sample"}
      onClick={play}
    >
      {playing && waiting ? (
        <i className="spinner" />
      ) : (
        <Icon icon={playing ? StopIcon : PlayIcon} size={16} />
      )}
    </button>
  )
}

function Model({
  model: m,
  download,
  playing,
  waiting,
  play,
  remove,
}: {
  model: VoiceModel
  download?: { percent?: number; error?: string }
  playing: boolean
  waiting: boolean
  play: () => void
  remove: () => void
}) {
  return (
    <li className="audio-row" aria-label={m.name}>
      {m.installed ? (
        <Hear name={m.name} playing={playing} waiting={waiting} play={play} />
      ) : (
        <span className="audio-mark">
          <Icon icon={AudioWave01Icon} size={16} />
        </span>
      )}
      <div>
        <b>{m.name}</b>
        <p>{m.about}</p>
        <small>
          {[
            plural(m.voices, "voice"),
            m.languages > 1 ? m.languages + " languages" : "English",
            megabytes(m.size),
          ].join(" · ")}
          {" · "}
          <button
            className="audio-link"
            title={"About " + m.name}
            onClick={() => openLink(m.link)}
          >
            {m.licence}
          </button>
        </small>
        <small>{m.note}</small>
        {download?.error && <small role="alert">{download.error}</small>}
      </div>
      <div className="audio-actions">
        {m.unavailable ? (
          <small>{m.unavailable}</small>
        ) : m.installed ? (
          <Remove name={m.name} remove={remove} />
        ) : (
          <Getting id={m.id} name={m.name} size={m.size} />
        )}
      </div>
    </li>
  )
}

function Service({
  service: s,
  sample,
  playing,
  waiting,
  play,
  changed,
  remove,
}: {
  service: VoiceService
  sample?: string
  playing: boolean
  waiting: boolean
  play: (voice: string) => void
  changed: (next: VoiceService) => void
  remove: () => void
}) {
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, warn] = useState("")
  async function save(input: { key?: string; model?: string }) {
    warn("")
    setBusy(true)
    try {
      changed(await window.chop.voiceServices("save", s.id, input))
      setKey("")
      setOpen(false)
    } catch (e) {
      warn(problemOf(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="audio-row" aria-label={s.name}>
      {s.connected && sample ? (
        <Hear
          name={s.name}
          playing={playing}
          waiting={waiting}
          play={() => play(sample)}
        />
      ) : (
        <span className="audio-mark">
          <Icon icon={AudioWave01Icon} size={16} />
        </span>
      )}
      <div>
        <b>{s.name}</b>
        <p>{s.about}</p>
        {s.connected && (
          <small>
            Connected · {plural(s.voices, "voice")}
            {s.directs
              ? " · Acts out any direction"
              : s.delivery
                ? " · Takes a delivery"
                : ""}
          </small>
        )}
        {s.connected && s.models.length > 1 && (
          <select
            className="audio-choice"
            aria-label={s.name + " model"}
            value={s.model}
            disabled={busy}
            onChange={(e) => void save({ model: e.target.value })}
          >
            {s.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
        {open && (
          <form
            className="audio-key"
            onSubmit={(e) => {
              e.preventDefault()
              void save({ key, model: s.model })
            }}
          >
            <input
              type="password"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              aria-label={s.name + " API key"}
              placeholder="API key"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return
                e.preventDefault()
                setKey("")
                setOpen(false)
              }}
            />
            <button
              type="submit"
              className="audio-play"
              disabled={!key.trim() || busy}
            >
              {busy ? <i className="spinner" /> : null}
              {busy ? "Checking…" : "Connect"}
            </button>
            <button
              type="button"
              className="audio-link"
              onClick={() => openLink(s.keys)}
            >
              Get a key
            </button>
          </form>
        )}
        {problem && <small role="alert">{problem}</small>}
      </div>
      <div className="audio-actions">
        {open ? (
          <button
            className="audio-quiet"
            disabled={busy}
            onClick={() => {
              setKey("")
              warn("")
              setOpen(false)
            }}
          >
            Cancel
          </button>
        ) : s.connected ? (
          <>
            <button
              className="audio-quiet"
              aria-label={"Change the key for " + s.name}
              onClick={() => setOpen(true)}
            >
              Change key
            </button>
            <Remove name={s.name} remove={remove} />
          </>
        ) : (
          <button
            className="pill"
            aria-label={"Connect " + s.name}
            onClick={() => setOpen(true)}
          >
            Connect
          </button>
        )}
      </div>
    </li>
  )
}
