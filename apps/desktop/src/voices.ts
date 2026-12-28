import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { MenuItem, Voice, VoiceHow } from "./library"

export const problemOf = (e: unknown) =>
  String(e).split("Error: ").at(-1) || "Something went wrong. Try again."
export const noVoice = (id: string) => /^(none|off|no)$/i.test(id)
export const megabytes = (size: number) => Math.round(size / 1e6) + " MB"

let voiceList: Promise<Voice[]> | undefined
const changed = "voiceschange"
export const voicesChanged = () => window.dispatchEvent(new Event(changed))
export function useVoices() {
  const [voices, setVoices] = useState<Voice[]>([])
  useEffect(() => {
    let live = true
    const show = () =>
      void voiceList?.then((list) => {
        if (live) setVoices(list)
      })
    const load = () => {
      voiceList = window.chop.voices().catch(() => [])
      show()
    }
    if (voiceList) show()
    else load()
    // Someone may have just added a better voice in System Settings.
    window.addEventListener("focus", load)
    window.addEventListener(changed, load)
    return () => {
      live = false
      window.removeEventListener("focus", load)
      window.removeEventListener(changed, load)
    }
  }, [])
  return voices
}

// Downloads go on when their page is closed, so they live out here.
export type Download = { percent?: number; error?: string }
let downloads: Record<string, Download> = {}
const watching = new Set<() => void>()
function setDownload(id: string, next: Download) {
  downloads = { ...downloads, [id]: next }
  watching.forEach((f) => f())
}
const watchDownloads = (f: () => void) => {
  watching.add(f)
  return () => void watching.delete(f)
}
export const useDownloads = () =>
  useSyncExternalStore(watchDownloads, () => downloads)
export async function downloadVoices(id: string) {
  if (downloads[id]?.percent !== undefined) return false
  setDownload(id, { percent: 0 })
  try {
    const done = await window.chop.downloadVoices(id, (percent) =>
      setDownload(id, { percent })
    )
    setDownload(id, {})
    if (done) voicesChanged()
    return done
  } catch (e) {
    setDownload(id, { error: problemOf(e) })
    return false
  }
}

// How a line can be said. Only some cloud voices take directions.
export const deliveries = [
  "calm",
  "warm",
  "cheerful",
  "playful",
  "excited",
  "confident",
  "serious",
  "mysterious",
  "sad",
  "scared",
  "angry",
  "urgent",
]
export const titled = (word: string) => word[0].toUpperCase() + word.slice(1)
export const speeds = [
  { label: "Very slow", value: 0.75 },
  { label: "Slow", value: 0.85 },
  { label: "Normal", value: 1 },
  { label: "Fast", value: 1.15 },
  { label: "Very fast", value: 1.3 },
]

// The same rule as in voice.cjs: "ElevenLabs" or "Bella (ElevenLabs)".
function serviceVoice(key: string, voices: Voice[]) {
  const own = voices.filter(
    (v) =>
      v.cloud &&
      [v.cloud, v.source!.toLowerCase()].some((name) => key.includes(name))
  )
  if (!own.length) return
  const name = key
    .replaceAll(own[0].source!.toLowerCase(), " ")
    .replaceAll(own[0].cloud!, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
  return name
    ? own.find((v) => v.name.toLowerCase() === name)
    : (own.find((v) => v.usual) ??
        own.find((v) => /^en/.test(v.language) && !/^untitled/i.test(v.name)) ??
        own[0])
}
export function currentVoice(id: string, voices: Voice[]) {
  const key = id.toLowerCase()
  return (
    voices.find((v) => v.id.toLowerCase() === key) ??
    voices.find((v) => v.name.toLowerCase() === key) ??
    (id
      ? serviceVoice(key, voices)
      : (voices.find((v) => v.usual) ?? voices.find((v) => !v.source)))
  )
}
// Two voices can share a name, so say where this one comes from.
export const voiceHome = (voice?: Voice) =>
  !voice
    ? ""
    : (voice.source ??
      (voice.engine ? (engineNames[voice.engine] ?? voice.engine) : "This Mac"))
// Voices from connected services that can act a line.
export const actors = (voices: Voice[]) =>
  voices.filter((v) => v.cloud && v.delivery)
export const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(undefined, { type: "language" }).of(code)!
  } catch {
    return code
  }
}
// Apple's licence covers personal, non-commercial use and rules out sharing.
export const personal = (id: string, voices: Voice[]) => {
  const voice = noVoice(id) ? undefined : currentVoice(id, voices)
  return !!voice && !voice.source && !voice.engine
}
export const voiceLabel = (id: string, voices: Voice[]) =>
  noVoice(id)
    ? "No voice"
    : (currentVoice(id, voices)?.name ??
      (id.split(/[/#]/).at(-1) || "Default voice"))
export const engineNames: Record<string, string> = {
  kokoro: "Kokoro",
  supertonic: "Supertonic",
  pocket: "Pocket TTS",
  kitten: "Kitten TTS",
  piper: "Piper",
}

// Where a voice comes from decides what it costs and what it may be used for,
// so the menu is sorted by that. This Mac's language comes first.
export function voiceMenu(
  id: string | undefined,
  voices: Voice[],
  { silent = true, main }: { silent?: boolean; main?: string } = {}
): MenuItem[] {
  const chosen =
    id === undefined || noVoice(id) ? undefined : currentVoice(id, voices)
  const mac = voices.filter((v) => !v.source && !v.engine)
  const local = voices.filter((v) => v.engine)
  const base = (v: Voice) => v.language.split("-")[0]
  const own = mac.length ? base(mac[0]) : "en"
  const item = (v: Voice, note = true): MenuItem => ({
    id: v.id,
    label: v.name + (v.quality ? " · " + v.quality : ""),
    sublabel: note && v.language ? languageName(v.language) : undefined,
    checked: v === chosen,
  })
  const group = (list: Voice[], key: (v: Voice) => string) =>
    [...new Set(list.map(key))].map((name) => ({
      name,
      list: list.filter((v) => key(v) === name),
    }))
  // A long list is easier to read one language at a time.
  const byLanguage = (list: Voice[]): MenuItem[] => {
    const groups = group(list, (v) => v.language).sort(
      (a, b) =>
        Number(base(b.list[0]) === own) - Number(base(a.list[0]) === own) ||
        languageName(a.name).localeCompare(languageName(b.name))
    )
    return groups.length < 2 || list.length < 9
      ? list.map((v) => item(v, groups.length > 1))
      : groups.map(({ name, list }) => ({
          label: name ? languageName(name) : "Any language",
          children: list.map((v) => item(v, false)),
        }))
  }
  const others = mac.filter((v) => base(v) !== own)
  return [
    ...(main === undefined
      ? []
      : [
          { id: "main", label: main, checked: id === undefined },
          { label: "-" },
        ]),
    ...(local.length
      ? [
          { label: "Downloaded · Fine to publish", header: true },
          ...group(local, (v) => v.engine!).map(({ name, list }) => ({
            label: engineNames[name] ?? name,
            children: byLanguage(list),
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
    ...group(
      voices.filter((v) => v.source),
      (v) => v.source!
    ).map(({ name, list }) => ({
      label: name,
      sublabel: list[0].local ? "On your network" : "Sends the script online",
      children: byLanguage(list),
    })),
    { label: "This Mac’s own · Personal videos only", header: true },
    ...mac.filter((v) => base(v) === own).map((v) => item(v)),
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
    ...(silent
      ? [
          { label: "-" },
          {
            id: "none",
            label: "No voice",
            checked: id !== undefined && noVoice(id),
          },
        ]
      : []),
    { label: "-" },
    { id: "manage", label: "Get more voices…" },
  ]
}

// One sound at a time. Leaving the page stops it.
export function useSample(warn: (text: string) => void) {
  const [playing, setPlaying] = useState("")
  // Making the sound can take a few seconds. Only then does it play.
  const [waiting, wait] = useState(false)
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
    wait(false)
  }, [])
  useEffect(() => stop, [stop])
  async function play(
    key: string,
    make: () => Promise<ArrayBuffer | undefined>,
    volume = 1
  ) {
    const same = playing === key
    stop()
    if (same) return
    const mine = turn.current
    setPlaying(key)
    wait(true)
    warn("")
    try {
      const sound = await make()
      if (turn.current !== mine) return
      if (!sound) return stop()
      const player = new Audio(
        URL.createObjectURL(new Blob([sound], { type: "audio/wav" }))
      )
      audio.current = player
      player.volume = volume
      player.onended = stop
      wait(false)
      await player.play()
    } catch (e) {
      if (turn.current !== mine) return
      warn(problemOf(e))
      stop()
    }
  }
  const say = (
    key: string,
    voice: string,
    speed: number,
    text: string,
    how?: VoiceHow & { volume?: number }
  ) =>
    play(
      key,
      () =>
        window.chop.voiceSample(voice, speed, text, {
          delivery: how?.delivery,
          direction: how?.direction,
          take: how?.take,
        }),
      how?.volume
    )
  return { playing, waiting, play, say, stop }
}
