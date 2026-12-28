// One look at a whole video for an agent: the checks and the frames together.
// They open separate browsers, so they run side by side.
const { spawn } = require("node:child_process")
const { promises: fs } = require("node:fs")
const { join, resolve } = require("node:path")

// The CLI prints progress before its JSON report.
function report(stdout) {
  const start = stdout.search(/^\{\s*$/m)
  if (start < 0) return null
  try {
    return JSON.parse(stdout.slice(start))
  } catch {
    return null
  }
}

// Advice for a different editor that splits scenes into separate files. This
// app keeps the whole cut in index.html.
const ignored = new Set([
  "nested_structure_needs_subcomposition",
  "composition_file_too_large",
  "timeline_track_too_dense",
])

function summarizeCheck(data) {
  // It can stop before it looks at anything. That isn't a clean result.
  if (data.error)
    return "The check could not run. " + (data.error.message || "")
  const lines = []
  let errors = 0
  for (const [area, result] of Object.entries(data)) {
    for (const finding of result?.findings ?? []) {
      // Notes such as "no sound" are the user's choice, not a fault.
      if (finding.severity === "info" || ignored.has(finding.code)) continue
      if (finding.severity === "error") errors++
      lines.push(
        `${finding.severity.toUpperCase()} ${area}/${finding.code}` +
          (finding.time ? ` at ${finding.time}s` : "") +
          (finding.selector ? ` on ${finding.selector}` : "") +
          ": " +
          finding.message +
          (finding.fixHint ? " Fix: " + finding.fixHint : "")
      )
    }
  }
  lines.sort((a, b) => Number(b.startsWith("E")) - Number(a.startsWith("E")))
  return (
    (errors
      ? errors + " error(s) to fix.\n"
      : data.ok === false
        ? "The check did not pass, but named no error.\n"
        : "No errors.\n") + lines.slice(0, 40).join("\n")
  ).trim()
}

function hyperframes(args, cwd) {
  const cli = join(__dirname, "node_modules/hyperframes/bin/hyperframes.mjs")
  return new Promise((settle) => {
    const child = spawn(process.execPath, [cli, ...args], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    })
    let stdout = "",
      stderr = ""
    child.stdout.on("data", (data) => (stdout += data))
    child.stderr.on("data", (data) => (stderr += data))
    child.once("error", (error) => settle({ stdout, stderr: error.message }))
    child.once("close", () => settle({ stdout, stderr }))
  })
}
// One part of a video that several agents build has the whole video's clock, but
// only its own scenes. Anywhere else this is null.
async function partRange(dir) {
  const html = await fs
    .readFile(join(dir, "index.html"), "utf8")
    .catch(() => "")
  const stage = html.match(
    /<\w+(?=[^>]*\sdata-composition-id=)(?=[^>]*\sdata-part=)[^>]*>/
  )?.[0]
  const [from, to] = ["from", "to"].map((name) =>
    Number(stage?.match(`\\sdata-part-${name}="([^"]+)"`)?.[1] ?? NaN)
  )
  return from >= 0 && to > from ? { from, to } : null
}
const reason = ({ stdout, stderr }) => (stderr || stdout).trim().slice(-1200)

function options(args) {
  let dir = ".",
    times
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--at") {
      times = (args[++i] ?? "").split(",").map((time) => time.trim())
      if (!times.every((time) => /^\d+(\.\d+)?$/.test(time)))
        throw Error("Give times in seconds, such as --at 0,1.2,2.8.")
      if (times.length > 9) throw Error("Give at most nine times.")
    } else if (args[i].startsWith("-"))
      throw Error("Use: review [FOLDER] [--at 0,1.2,2.8]")
    else dir = args[i]
  }
  return { dir: resolve(dir), times }
}

const help = `Checks the video in this folder and takes pictures of all of it, in one step.
Use: review [FOLDER] [--at 0,1.2,2.8]
--at also takes close looks at up to nine moments, in seconds.
In a part of a video it looks at that part's own time only.`

async function command(args, run = hyperframes) {
  if (args.some((arg) => /^(?:-h|--help|help)$/.test(arg))) return help
  const { dir, times } = options(args)
  const part = await partRange(dir)
  // The last frame of a part already belongs to the next one.
  const range = part
    ? ["--range", `${part.from},${Number((part.to - 0.04).toFixed(3))}`]
    : []
  // A snapshot clears its folder first, so each set has its own.
  const shoot = async (name, title, extra) => {
    const out = join(dir, "edit/frames", name)
    const result = await run(
      ["snapshot", dir, ...extra, "--json", "-o", out],
      dir
    )
    const data = report(result.stdout)
    const files = data?.contactSheets?.length
      ? data.contactSheets
      : data?.frames?.map((frame) => frame.path)
    return files?.length
      ? title + "\n" + files.join("\n")
      : title + "\nThe frames could not be rendered. " + reason(result)
  }
  const [checked, ...frames] = await Promise.all([
    run(["check", dir, "--json", ...range], dir).then((result) => {
      const data = report(result.stdout)
      return data
        ? summarizeCheck(data).slice(0, 7000)
        : "The check could not run. " + reason(result)
    }),
    shoot(
      "all",
      part
        ? `Your part, ${part.from}s to ${part.to}s. Open every image:`
        : "The whole video. Open every image:",
      ["--frames", "17", ...range]
    ),
    ...(times
      ? [
          shoot("close", "The times you asked for. Open every image:", [
            "--at",
            times.join(","),
            "--no-end",
          ]),
        ]
      : []),
  ])
  return ["CHECK", checked, "", "FRAMES", ...frames].join("\n")
}

module.exports = { command, partRange, report, summarizeCheck }

// Findings are an answer, not a failure. Agents shorten the output of commands
// that fail, and would lose part of the list.
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
