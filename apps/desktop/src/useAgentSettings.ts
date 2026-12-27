import { useEffect, useState } from "react"
import type { ModelSettings, Provider } from "./library"
import { modelChoices, modelName } from "./modelChoices"
import { providers } from "./providers"

type Picks = Record<string, string>

// Every model of every connection, written as "<connection>/<model>".
function connected(
  catalog: ModelSettings | undefined,
  get: (key: string) => string,
  set: (key: string, value: string) => void
) {
  const connections = catalog?.connections ?? []
  const labels: Record<string, string> = {}
  const efforts: Record<string, string[] | undefined> = {}
  for (const { id, name, models } of connections)
    for (const model of models) {
      const ref = id + "/" + model.id
      const short = model.id.split("/").at(-1)!
      labels[ref] = connections.length > 1 ? short + " · " + name : short
      efforts[ref] = model.efforts
    }
  const choices = Object.keys(labels)
  // Keep a removed model visible as chosen, so the app never swaps servers
  // without the user picking one.
  const saved = get("model.api")
  const model = saved || choices[0] || ""
  if (model && !labels[model] && catalog)
    labels[model] = model.slice(model.indexOf("/") + 1) + " (removed)"
  const effortKey = "effort.api." + model
  const options = efforts[model]?.length
    ? efforts[model]
    : ["low", "medium", "high"]
  const preferred = get(effortKey)
  return {
    provider: "api" as const,
    model,
    choices,
    older: [] as string[],
    labels,
    reasoning: {
      automatic: choices.length ? "Model decides" : "No connections yet",
      defaultModel: "",
      defaultEffort: "",
      effort: options.includes(preferred) ? preferred : "",
      options,
      pick: (value: string) => set(effortKey, value),
    },
    pickModel: (value: string) => set("model.api", value),
    pickProvider: (value: Provider) => set("agent", value),
    effortKey,
  }
}

function resolve(
  catalog: ModelSettings | undefined,
  provider: Provider,
  get: (key: string) => string,
  set: (key: string, value: string) => void
) {
  const modelKey = "model." + provider
  if (provider === "api") return connected(catalog, get, set)
  const model = get(modelKey)
  const models = catalog?.models ?? []
  const defaults = catalog?.[provider]
  const automatic = provider === "claude" ? "Claude chooses" : "Codex chooses"
  const claude = provider === "claude" ? (catalog?.claudeModels ?? []) : []
  const known = claude.filter((m) => m.slug !== "default")
  const { choices, older } = modelChoices(
    provider === "codex"
      ? models.map((m) => m.slug)
      : known.length
        ? known.filter((m) => !m.older).map((m) => m.slug)
        : ["opus", "sonnet", "haiku"],
    known.some((m) => m.older && m.slug === model) ? "" : model
  )
  older.push(...known.filter((m) => m.older).map((m) => m.slug))
  // An alias follows the newest version. Say which one the CLI will run.
  const label = (id: string) => {
    const slug = id.replace(/\[1m\]$/i, "")
    const resolved = claude.find((m) => m.slug === slug)?.resolved
    return modelName(resolved ? resolved + id.slice(slug.length) : id)
  }
  const defaultModel =
    defaults?.model || claude.find((m) => m.slug === "default")?.resolved || ""
  const effortKey = "effort." + provider + "." + model
  const selectedModel = models.find(
    (m) => m.slug === (model || defaults?.model)
  )
  const claudeModel = claude.find((m) => m.slug === (model || defaultModel))
  const levels =
    provider === "claude"
      ? claudeModel?.levels.length
        ? claudeModel.levels
        : ["low", "medium", "high", "xhigh", "max"]
      : selectedModel?.levels.filter((l) =>
          [
            "minimal",
            "low",
            "medium",
            "high",
            "xhigh",
            "max",
            "ultra",
            "persistent",
            "none",
          ].includes(l)
        )
  const options = levels?.length ? levels : ["low", "medium", "high", "xhigh"]
  const preferred = get(effortKey)
  const effort = options.includes(preferred) ? preferred : ""
  const configured =
    defaults?.effort ||
    (provider === "codex" ? selectedModel?.defaultEffort : "")
  const reasoning = {
    automatic,
    defaultModel: defaultModel && label(defaultModel),
    defaultEffort: configured && options.includes(configured) ? configured : "",
    effort,
    options,
    pick: (value: string) => set(effortKey, value),
  }
  return {
    provider,
    model,
    choices,
    older,
    labels: Object.fromEntries(
      [model, ...choices, ...older].filter(Boolean).map((id) => [id, label(id)])
    ),
    reasoning,
    pickModel: (value: string) => set(modelKey, value),
    pickProvider: (value: Provider) => set("agent", value),
    effortKey,
  }
}

export function useAgentSettings(
  storageKey: string,
  address: string,
  detected: Provider,
  previous?: Provider
) {
  const [catalog, setModels] = useState<ModelSettings>()
  useEffect(() => {
    const refresh = () => window.chop.models().then(setModels)
    void refresh()
    window.addEventListener("focus", refresh)
    window.addEventListener("connections-changed", refresh)
    return () => {
      window.removeEventListener("focus", refresh)
      window.removeEventListener("connections-changed", refresh)
    }
  }, [])
  // Existing global model and effort preferences become the defaults.
  const [defaults, setDefaults] = useState<Picks>({})
  const get = (key: string) => defaults[key] ?? localStorage.getItem(key) ?? ""
  const save = (key: string, value: string) => {
    localStorage.setItem(key, value)
    setDefaults((old) => ({ ...old, [key]: value }))
  }
  const agent = get("agent")
  const fallback = providers.find((name) => name === agent) ?? detected
  const [threads, setThreads] = useState<Record<string, Picks>>(() =>
    JSON.parse(localStorage.getItem(storageKey) || "{}")
  )
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(threads))
  }, [storageKey, threads])
  const picks = threads[address] ?? {}
  const provider =
    providers.find((name) => name === picks.agent) ?? previous ?? fallback
  const current = resolve(
    catalog,
    provider,
    (key) => picks[key] ?? get(key),
    (key, value) => {
      setThreads((old) => ({
        ...old,
        [address]: { ...old[address], agent: provider, [key]: value },
      }))
    }
  )
  // A sent draft gets a permanent thread address. Leave its reusable
  // “New video” slot clean and keep this thread's choices across restarts.
  function rememberThread(target: string) {
    setThreads((old) => {
      const next = { ...old }
      delete next[address]
      next[target] = {
        ...old[address],
        agent: provider,
        ["model." + provider]: current.model,
        [current.effortKey]: current.reasoning.effort,
      }
      return next
    })
  }
  // A connected iPhone shows and uses the same model as each thread here.
  const chosen = ({ provider, model, labels, reasoning }: typeof current) => ({
    provider,
    model,
    label: model ? (labels[model] ?? model) : reasoning.defaultModel,
    effort: reasoning.effort,
  })
  const agents = {
    providers: Object.fromEntries(
      providers.map((name) => [name, chosen(resolve(catalog, name, get, save))])
    ),
    threads: Object.fromEntries(
      Object.entries(threads).flatMap(([id, own]) => {
        const name = providers.find((n) => n === own.agent)
        if (!name) return []
        const pick = (key: string) => own[key] ?? get(key)
        return [[id, chosen(resolve(catalog, name, pick, save))]]
      })
    ),
  }
  return {
    current,
    defaults: resolve(catalog, fallback, get, save),
    rememberThread,
    agents,
  }
}
