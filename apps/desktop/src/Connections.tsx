import { useCallback, useEffect, useState, type FormEvent } from "react"
import {
  Add01Icon,
  ApiIcon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ComputerIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import type { Connection, ConnectionInput, ConnectionModel } from "./library"
import "./connections.css"

type Found = Awaited<ReturnType<typeof discover>>[number]
type Draft = {
  id?: string
  name: string
  baseURL: string
  format: Connection["format"]
  auth: Connection["auth"]
  hasKey?: boolean
  headerNames?: string[]
  models: ConnectionModel[]
  needsKey?: boolean
}
const discover = () => window.chop.connections("discover")
const presets: (Omit<Draft, "models"> & { group: string })[] = [
  ...(
    [
      ["Ollama", "http://127.0.0.1:11434/v1"],
      ["LM Studio", "http://127.0.0.1:1234/v1"],
      ["llama.cpp", "http://127.0.0.1:8080/v1"],
      ["vLLM", "http://127.0.0.1:8000/v1"],
    ] as const
  ).map(([name, baseURL]) => ({
    group: "On this Mac",
    name,
    baseURL,
    format: "openai" as const,
    auth: "bearer" as const,
  })),
  ...(
    [
      ["Anthropic", "https://api.anthropic.com/v1", "anthropic", "x-api-key"],
      ["OpenAI", "https://api.openai.com/v1", "openai", "bearer"],
      ["OpenRouter", "https://openrouter.ai/api/v1", "openai", "bearer"],
      [
        "Google Gemini",
        "https://generativelanguage.googleapis.com/v1beta/openai",
        "openai",
        "bearer",
      ],
      ["Groq", "https://api.groq.com/openai/v1", "openai", "bearer"],
      ["DeepSeek", "https://api.deepseek.com/v1", "openai", "bearer"],
    ] as const
  ).map(([name, baseURL, format, auth]) => ({
    group: "With an API key",
    name,
    baseURL,
    format,
    auth,
    needsKey: true,
  })),
]
const blank: Draft = {
  name: "",
  baseURL: "",
  format: "openai",
  auth: "bearer",
  models: [],
}
const reason = (error: unknown) =>
  String(error).split("Error: ").at(-1) || "Something went wrong."
const host = (url: string) => (URL.canParse(url) ? new URL(url).host : url)

function abilities(model: ConnectionModel) {
  return [
    model.tools === false && "Can’t edit files",
    model.vision === true && "Sees images",
    model.vision === false && "No image input",
    model.contextLength &&
      Math.round(model.contextLength / 1024).toLocaleString() + "K context",
  ]
    .filter(Boolean)
    .join(" · ")
}

export function Connections({
  selected,
  use,
}: {
  selected: string
  use: (model: string) => void
}) {
  const [saved, setSaved] = useState<Connection[]>()
  const [found, setFound] = useState<Found[]>([])
  const [draft, edit] = useState<Draft | null>(null)
  const [removing, confirm] = useState("")
  const [problem, warn] = useState("")
  const load = useCallback(async () => {
    try {
      setSaved(await window.chop.connections())
    } catch (error) {
      setSaved([])
      warn(reason(error))
    }
  }, [])
  useEffect(() => {
    void (async () => load())()
    const look = () => void discover().then(setFound, () => setFound([]))
    look()
    window.addEventListener("focus", look)
    return () => window.removeEventListener("focus", look)
  }, [load])
  async function changed() {
    await load()
    window.dispatchEvent(new Event("connections-changed"))
  }
  async function add() {
    const choice = await window.chop.menu([
      ...["On this Mac", "With an API key"].flatMap((group, i) => [
        ...(i ? [{ label: "-" }] : []),
        { label: group, header: true },
        ...presets
          .filter((preset) => preset.group === group)
          .map(({ name }) => ({ id: name, label: name })),
      ]),
      { label: "-" },
      { id: "other", label: "Other Server…" },
    ])
    if (!choice) return
    warn("")
    const preset = presets.find(({ name }) => name === choice)
    edit(preset ? { ...preset, models: [] } : blank)
  }
  if (draft)
    return (
      <ConnectionForm
        key={draft.id ?? draft.baseURL}
        draft={draft}
        back={() => edit(null)}
        done={async (connection) => {
          edit(null)
          await changed()
          const [id] = selected.split("/")
          // Editing the connection in use must not leave a removed model set.
          if (
            !selected ||
            (id === connection.id &&
              !connection.models.some((m) => id + "/" + m.id === selected))
          )
            use(connection.id + "/" + connection.models[0].id)
        }}
      />
    )
  const fresh = found.filter(
    (server) =>
      !saved?.some(({ baseURL }) =>
        host(baseURL).endsWith(":" + new URL(server.baseURL).port)
      )
  )
  return (
    <section className="connections" aria-label="Connections">
      {saved?.map((connection) => (
        <div className="connection" key={connection.id}>
          <Icon icon={connection.local ? ComputerIcon : ApiIcon} size={19} />
          <div>
            <b>{connection.name}</b>
            <small>
              {host(connection.baseURL)} ·{" "}
              {connection.models.length === 1
                ? connection.models[0].id.split("/").at(-1)
                : connection.models.length + " models"}
            </small>
          </div>
          {removing === connection.id ? (
            <>
              <button autoFocus onClick={() => confirm("")}>
                Cancel
              </button>
              <button
                className="danger"
                onClick={async () => {
                  confirm("")
                  try {
                    await window.chop.connections("remove", connection.id)
                  } catch (error) {
                    warn(reason(error))
                  }
                  await changed()
                }}
              >
                Remove
              </button>
            </>
          ) : (
            <>
              <button
                aria-label={"Edit " + connection.name}
                onClick={() => edit(connection)}
              >
                Edit
              </button>
              <button
                aria-label={"Remove " + connection.name}
                onClick={() => confirm(connection.id)}
              >
                Remove
              </button>
            </>
          )}
        </div>
      ))}
      {fresh.map((server) => (
        <div className="connection" key={server.baseURL}>
          <Icon icon={ComputerIcon} size={19} />
          <div>
            <b>{server.name}</b>
            <small>
              Running at {host(server.baseURL)}
              {server.locked ? " · Needs a key" : ""}
            </small>
          </div>
          <button
            className="connect"
            aria-label={"Connect to " + server.name}
            onClick={() =>
              edit({
                ...blank,
                name: server.name,
                baseURL: server.baseURL,
                needsKey: server.locked,
              })
            }
          >
            Connect
          </button>
        </div>
      ))}
      {saved && !saved.length && !fresh.length && (
        <p>
          Use a model running on this Mac, such as one in Ollama or LM Studio,
          or any service with an OpenAI or Anthropic compatible API.
        </p>
      )}
      {problem && <p role="alert">{problem}</p>}
      <button className="add-connection" aria-haspopup="menu" onClick={add}>
        <Icon icon={Add01Icon} size={16} />
        Add connection
      </button>
    </section>
  )
}

function parseHeaders(text: string) {
  const lines = text.split("\n").filter((line) => line.trim())
  const pairs = lines.map((line) => {
    const colon = line.indexOf(":")
    if (colon < 1) throw Error("Write each header as Name: value.")
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
  })
  return Object.fromEntries(pairs) as Record<string, string>
}

function ConnectionForm({
  draft,
  back,
  done,
}: {
  draft: Draft
  back: () => void
  done: (connection: Connection) => Promise<void>
}) {
  const [name, setName] = useState(draft.name)
  const [baseURL, setURL] = useState(draft.baseURL)
  const [format, setFormat] = useState(draft.format)
  const [auth, setAuth] = useState(draft.auth)
  const [key, setKey] = useState("")
  const [headers, setHeaders] = useState("")
  const [models, setModels] = useState(draft.models)
  const [chosen, choose] = useState(draft.models.map((m) => m.id))
  const [filter, search] = useState("")
  const [manual, setManual] = useState("")
  const [busy, working] = useState("")
  const [problem, warn] = useState("")
  const [tested, setTested] = useState<Record<string, boolean>>({})
  function input(): ConnectionInput {
    return {
      id: draft.id,
      name,
      baseURL,
      format,
      auth,
      key,
      ...(headers.trim() && { headers: parseHeaders(headers) }),
    }
  }
  async function attempt(task: string, run: () => Promise<void>) {
    working(task)
    warn("")
    try {
      await run()
    } catch (error) {
      warn(reason(error))
    } finally {
      working("")
    }
  }
  const find = () =>
    attempt("find", async () => {
      const list = await window.chop.connections("models", input())
      if (!list.length)
        throw Error("The server has no models yet. Load one, then try again.")
      // Test results are better than what a server says about itself.
      setModels(
        list.map((model) => {
          const old = tested[model.id] && models.find((m) => m.id === model.id)
          return old
            ? { ...model, tools: old.tools, vision: old.vision }
            : model
        })
      )
      const kept = chosen.filter((id) => list.some((m) => m.id === id))
      choose(
        kept.length ? kept : list.length <= 12 ? list.map((m) => m.id) : []
      )
    })
  const test = (id: string) =>
    attempt("test:" + id, async () => {
      const result = await window.chop.connections("test", input(), id)
      setModels((all) =>
        all.map((m) => (m.id === id ? { ...m, ...result } : m))
      )
      setTested((old) => ({ ...old, [id]: true }))
      if (!result.tools)
        warn(
          "This model answered but didn’t use a tool, so it can’t edit videos. Try a model made for tool use."
        )
    })
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!models.length) return find()
    await attempt("save", async () => {
      const connection = await window.chop.connections("save", {
        ...input(),
        models: models.filter((m) => chosen.includes(m.id)),
      })
      await done(connection)
    })
  }
  const visible = models
    .filter((m) => m.id.toLowerCase().includes(filter.trim().toLowerCase()))
    .slice(0, 100)
  return (
    <form className="connections connection-form" onSubmit={submit}>
      <button type="button" className="connection-back" onClick={back}>
        <Icon icon={ArrowLeft01Icon} size={15} />
        Connections
      </button>
      <label>
        Name
        <input
          value={name}
          maxLength={60}
          placeholder="My server"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Server address
        <input
          autoFocus={!draft.baseURL}
          required
          value={baseURL}
          spellCheck={false}
          placeholder="https://example.com/v1"
          onChange={(e) => {
            setURL(e.target.value)
            setModels([])
          }}
        />
      </label>
      <label>
        API key
        <input
          type="password"
          autoFocus={!!draft.baseURL && !!draft.needsKey}
          autoComplete="off"
          value={key}
          placeholder={
            draft.hasKey
              ? "Saved. Type to replace it."
              : draft.needsKey
                ? "Paste your key"
                : "Only if the server needs one"
          }
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <details>
        <summary>
          Advanced
          <Icon icon={ArrowDown01Icon} size={14} />
        </summary>
        <label>
          API type
          <select
            value={format}
            onChange={(e) => {
              const next = e.target.value as Connection["format"]
              setFormat(next)
              setAuth(next === "anthropic" ? "x-api-key" : "bearer")
            }}
          >
            <option value="openai">OpenAI compatible</option>
            <option value="anthropic">Anthropic compatible</option>
          </select>
        </label>
        <label>
          Send the key as
          <select
            value={auth}
            onChange={(e) => setAuth(e.target.value as Connection["auth"])}
          >
            <option value="bearer">Authorization: Bearer</option>
            <option value="x-api-key">x-api-key</option>
            <option value="none">Don’t send a key</option>
          </select>
        </label>
        <label>
          Extra headers
          <textarea
            rows={2}
            value={headers}
            spellCheck={false}
            placeholder={
              draft.headerNames?.length
                ? "Saved: " + draft.headerNames.join(", ")
                : "Name: value"
            }
            onChange={(e) => setHeaders(e.target.value)}
          />
        </label>
      </details>
      {models.length > 0 && (
        <fieldset>
          <legend>Models</legend>
          {models.length > 12 && (
            <input
              type="search"
              aria-label="Search models"
              placeholder={"Search " + models.length + " models"}
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          )}
          <div className="connection-models">
            {visible.map((model) => (
              <div key={model.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={chosen.includes(model.id)}
                    onChange={(e) =>
                      choose((all) =>
                        e.target.checked
                          ? [...all, model.id]
                          : all.filter((id) => id !== model.id)
                      )
                    }
                  />
                  <span>
                    <b title={model.id}>{model.id}</b>
                    <small data-warning={model.tools === false}>
                      {tested[model.id] && model.tools
                        ? "Works for editing" +
                          (model.vision
                            ? " and sees images"
                            : ", but can’t see frames")
                        : abilities(model) || "Not tested"}
                    </small>
                  </span>
                </label>
                <button
                  type="button"
                  disabled={!!busy}
                  aria-label={"Test " + model.id}
                  onClick={() => test(model.id)}
                >
                  {busy === "test:" + model.id ? (
                    <i className="spinner" />
                  ) : tested[model.id] && model.tools ? (
                    <Icon icon={Tick02Icon} size={15} strokeWidth={2.5} />
                  ) : null}
                  Test
                </button>
              </div>
            ))}
            {!visible.length && <small>No matching models</small>}
          </div>
        </fieldset>
      )}
      <div className="manual-model">
        <input
          aria-label="Model name"
          placeholder="Or type a model name"
          value={manual}
          spellCheck={false}
          onChange={(e) => setManual(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            e.preventDefault()
            addManual()
          }}
        />
        <button type="button" disabled={!manual.trim()} onClick={addManual}>
          Add
        </button>
      </div>
      {problem && <p role="alert">{problem}</p>}
      <div className="connection-actions">
        {models.length > 0 && (
          <button type="button" disabled={!!busy} onClick={find}>
            Refresh models
          </button>
        )}
        <button
          className="guide-primary"
          disabled={!!busy || (models.length > 0 && !chosen.length)}
        >
          {busy === "find"
            ? "Connecting…"
            : busy === "save"
              ? "Saving…"
              : models.length
                ? "Save connection"
                : "Find models"}
        </button>
      </div>
    </form>
  )
  function addManual() {
    const id = manual.trim()
    if (!id) return
    if (!models.some((m) => m.id === id)) setModels((all) => [{ id }, ...all])
    choose((all) => [...new Set([...all, id])])
    setManual("")
  }
}
