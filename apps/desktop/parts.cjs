// Several agents can build one long video at the same time. `parts split`
// divides the approved scenes and gives each agent a complete video folder of
// its own. `parts done` checks a finished part and puts it in the video.
const { promises: fs, constants } = require("node:fs")
const { createHash, randomUUID } = require("node:crypto")
const { createRequire } = require("node:module")
const { basename, dirname, join, resolve } = require("node:path")
const { kit } = require("./studio.cjs")
const { atomic, directory } = require("./projects.cjs")
const { inputs, digest } = require("./inputs.cjs")
const { open, partOf } = require("./effects.cjs")
const catalogue = require("./kit/shots/shots.json")
// HyperFrames reads pages with these too, so they are always there.
const tools = createRequire(require.resolve("hyperframes/package.json"))

const folder = "edit/parts"
const least = { scenes: 6, seconds: 40 }
const ideal = 25
const most = 4
// How far a transition may reach back over the cut before its part.
const early = 1.5
// A sound may ring on after the picture of its part has gone.
const ringing = 3
const close = 0.02
const round = (n) => Number(n.toFixed(3))
const hash = (text) => createHash("sha256").update(text).digest("hex")
const exists = (path) => fs.stat(path).catch(() => null)
const list = (items) =>
  items.length < 2
    ? items.join("")
    : items.slice(0, -1).join(", ") + " and " + items.at(-1)

// ---- Which scenes go together ---------------------------------------------

// Parts take about the same time and start where the look changes, if that
// is close enough.
function group(scenes) {
  const end = scenes.at(-1).start + scenes.at(-1).duration
  const total = end - scenes[0].start
  if (scenes.length < least.scenes || total < least.seconds) return []
  const count = Math.min(most, Math.max(2, Math.round(total / ideal)))
  const share = total / count
  let best
  const visit = (from, cuts, cost) => {
    if (best && cost >= best.cost) return
    const left = count - cuts.length
    const length = (to) =>
      (to < scenes.length ? scenes[to].start : end) - scenes[from].start
    const price = (to) => ((length(to) - share) / share) ** 2
    if (left === 1) {
      const sum = cost + price(scenes.length)
      if (!best || sum < best.cost) best = { cost: sum, cuts }
      return
    }
    for (let to = from + 1; to <= scenes.length - left + 1; to++) {
      const same = (scenes[to].look ?? "") === (scenes[to - 1].look ?? "")
      visit(to, [...cuts, to], cost + price(to) + (same ? 0.12 : 0))
    }
  }
  visit(0, [], 0)
  const edges = [0, ...best.cuts, scenes.length]
  return edges.slice(1).map((to, i) => [edges[i], to])
}
const labelOf = (from, to) =>
  to - from > 1 ? `Scenes ${from + 1}–${to}` : `Scene ${from + 1}`

// ---- State -----------------------------------------------------------------

const stateFile = (dir) => join(dir, folder, "parts.json")
const readState = (dir) =>
  fs
    .readFile(stateFile(dir), "utf8")
    .then(JSON.parse)
    .catch(() => null)
const page = (dir) =>
  fs.readFile(join(dir, "index.html"), "utf8").catch(() => "")
const finished = (dir, n) => join(dir, folder, "done", n + ".html")
const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === "EPERM"
  }
}

// Agents finish at the same time. Each waits for its turn to join, and a lock
// that a stopped program left behind doesn't hold up the others.
async function locked(dir, work) {
  const path = join(await directory(join(dir, folder)), "lock")
  const token = JSON.stringify({ pid: process.pid, id: randomUUID() })
  const mine = path + "." + randomUUID()
  await fs.writeFile(mine, token)
  try {
    for (let tries = 0; ; tries++) {
      // Linking a finished file means a lock always says whose it is.
      const taken = await fs.link(mine, path).then(
        () => true,
        (error) => {
          if (error.code !== "EEXIST") throw error
        }
      )
      if (taken) break
      const [owner, info] = await Promise.all([
        fs.readFile(path, "utf8").catch(() => null),
        exists(path),
      ])
      if (owner && info) {
        let pid
        try {
          pid = JSON.parse(owner).pid
        } catch {}
        if (!pid || !alive(pid) || Date.now() - info.mtimeMs > 120000) {
          const old = path + "." + randomUUID()
          if (
            await fs.rename(path, old).then(
              () => true,
              () => false
            )
          ) {
            // Someone else may have cleared it and taken a new one meanwhile.
            if ((await fs.readFile(old, "utf8").catch(() => "")) !== owner)
              await fs.link(old, path).catch(() => {})
            await fs.rm(old, { force: true })
          }
          continue
        }
      }
      if (tries > 1200)
        throw Error("Another part is still being joined. Run this again.")
      await new Promise((next) => setTimeout(next, 50 + Math.random() * 50))
    }
    try {
      return await work()
    } finally {
      if ((await fs.readFile(path, "utf8").catch(() => "")) === token)
        await fs.rm(path, { force: true })
    }
  } finally {
    await fs.rm(mine, { force: true })
  }
}

// ---- Files -----------------------------------------------------------------

async function copy(from, to) {
  await fs.mkdir(dirname(to), { recursive: true })
  const temp = join(dirname(to), "." + randomUUID() + ".tmp")
  try {
    await fs.copyFile(from, temp, constants.COPYFILE_FICLONE)
    await fs.rename(temp, to)
  } finally {
    await fs.rm(temp, { force: true })
  }
}
const stamp = ({ size, mtimeMs }) => size + ":" + mtimeMs

// Every file under a folder. Links count as what they point to.
async function walk(root, name, skip = () => false, above = []) {
  const real = await fs.realpath(join(root, name)).catch(() => null)
  if (!real || above.includes(real)) return []
  const found = []
  for (const entry of (await fs.readdir(real)).sort()) {
    const path = name + "/" + entry
    if (entry.startsWith(".") || skip(path)) continue
    const info = await exists(join(root, path))
    if (info?.isDirectory())
      found.push(...(await walk(root, path, skip, [...above, real])))
    else if (info?.isFile()) found.push([path, info])
  }
  return found
}
const kept = /^edit\/(?:parts|frames|part-\d+)$/

// Copies what a part needs, and brings shared files up to date later. A file
// that its agent changed stays as it is.
async function supply(dir, n) {
  const target = join(dir, folder, String(n))
  const notes = join(dir, folder, `files-${n}.json`)
  const before = await fs
    .readFile(notes, "utf8")
    .then(JSON.parse)
    .catch(() => ({}))
  const now = {}
  for (const top of ["assets", "Transcripts", "edit"]) {
    if ((await exists(join(dir, top)))?.isDirectory())
      await fs.mkdir(join(target, top), { recursive: true })
    for (const [path, info] of await walk(dir, top, (p) => kept.test(p))) {
      const to = join(target, path)
      const there = await exists(to)
      const old = before[path]
      if (there && (old?.[0] === stamp(info) || old?.[1] !== stamp(there))) {
        if (old) now[path] = old
        continue
      }
      await copy(join(dir, path), to)
      now[path] = [stamp(info), stamp(await fs.stat(to))]
    }
  }
  await atomic(notes, now)
}

// ---- The folder of one part ------------------------------------------------

const baseStyle = ({ width, height, background }) => `      body {
        margin: 0;
      }
      #root {
        position: relative;
        width: ${width}px;
        height: ${height}px;
        overflow: hidden;
        background: ${background};
      }
      .clip {
        position: absolute;
        inset: 0;
      }
`
const stageTag = ({ width, height, duration }, extra = "") => `    <div
      id="root"
      data-composition-id="root"
      data-width="${width}"
      data-height="${height}"
      data-start="0"
      data-duration="${duration}"${extra}
    >`
const hint = "Your scenes. Every background goes on a clip, never on #root."
const libraries = ["edit/lib/anime.umd.min.js", "edit/lib/motion.js"]
const skeleton = (state, part) => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
${baseStyle(state)}    </style>
    <style>
      /* ${hint} */
    </style>
  </head>
  <body>
${stageTag(
  state,
  `
      data-part="${part.n}"
      data-part-from="${part.from}"
      data-part-to="${part.to}"`
)}
${part.audio.map((tag) => "      " + tag + "\n").join("")}    </div>
${libraries.map((src) => `    <script src="${src}"></script>\n`).join("")}    <script>
      const { createTimeline, stagger, svg } = anime
      const tl = createTimeline({
        autoplay: false,
        defaults: { ease: "outExpo", duration: 700 },
      })
      // tl.add(target, values, time). The time is in ms of the whole video.
      window.__timelines = { root: motion(tl) }
    </script>
  </body>
</html>
`

// The commands of a scene, with ids that no other part uses. A look is also
// shown to every agent that needs it, not only for its first scene.
function commandsOf(scenes, all, n) {
  const shown = new Map(
    all
      .flatMap((s) => s.run ?? [])
      .filter((c) => c.startsWith("looks show "))
      .map((c) => [c.slice(11).toLowerCase(), c])
  )
  const seen = new Set()
  return scenes.map((scene) => {
    const show = shown.get((scene.look ?? "").toLowerCase())
    const first = show && !seen.has(show) ? [show] : []
    if (show) seen.add(show)
    return [
      ...first,
      ...(scene.run ?? [])
        .filter((c) => !c.startsWith("looks show "))
        .map((c) =>
          c.replace(/^(shots|effects) add (\w+)/, (text, _, name) => {
            const short = name.replace(/\B[A-Z]/g, (l) => "-" + l).toLowerCase()
            return `${text} --id ${`p${n}-${scene.id}-${short}`.slice(0, 60)}`
          })
        ),
    ]
  })
}
const times = (s) => `${s.start}s to ${round(s.start + s.duration)}s`
const short = (text, max) =>
  text && text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text

function brief({ state, part, board, voiceover, shared }) {
  const { scenes } = voiceover
  const at = scenes.findIndex((s) => s.id === part.scenes[0].id)
  const own = scenes.slice(at, at + part.scenes.length)
  const run = commandsOf(own, scenes, part.n)
  const { n, from, to } = part
  const beside = (scene, where) =>
    scene
      ? `${where} (scene "${scene.id}", ${times(scene)}${scene.look ? `, look ${scene.look}` : ""}): ${scene.show || scene.say || "nothing described"}`
      : where === "Just before"
        ? "Your part opens the video. Its first frame is the thumbnail."
        : "Your part ends the video. Hold its last frame for at least a second."
  return `# ${part.label}: part ${n} of ${state.parts.length}

You build ${part.label.toLowerCase()} of "${board.title || "this video"}", from ${from}s to ${to}s. Other agents build the rest at the same time. The app joins all parts into one video.

## Rules

- Work only inside this folder. It is a complete video folder with copies of the shared files. Don't open or change the video's own index.html or another part.
- Every time is a time of the whole video. Your first frame is at ${from}s, not at 0s. In \`tl.add\` that is ${Math.round(from * 1000)} ms. #root already has the full length, so leave its attributes alone.
- index.html is ready to fill in: the stage, the approved voice lines, the libraries and an empty timeline. Leave every voice line exactly as it is.
- Start every id with \`p${n}-\`, also the ids in SVG such as gradients, filters and masks. A scene's clip is \`p${n}-\` and its scene id, such as \`p${n}-${own[0].id}\`.
- Every scene has a clip that starts exactly at its start, and something is on screen until its end. Everything you show is directly inside #root as a clip, with \`class="clip"\`, an id, \`data-start\`, \`data-duration\` and \`data-track-index\`.
- Nothing starts before ${from}s or ends after ${to}s.${at ? ` Only a transition over the cut at ${from}s may start earlier, at most ${early}s. That transition is yours. The scene before it isn't in this folder, so you see an empty background under it.` : ""}${at + own.length < scenes.length ? ` The transition over the cut at ${to}s belongs to the next part. End on a full picture.` : ""}
- Class names are yours alone: your CSS and your script only reach your own clips after joining. So paint backgrounds on clips and never on #root or body. Write all CSS in <style> and all code in inline <script> tags of index.html.
- Use one timeline and end with \`window.__timelines = { root: motion(tl) }\`. Module scripts are only for 3D, with scene3d.
- Put new files in \`edit/part-${n}/\`. Don't change shared files.
- Never use \`Math.random()\`, \`Date\`, \`setTimeout\`, \`setInterval\` or \`requestAnimationFrame\`.

Read sections 2, 3 and 4 of ${kit}/PLAYBOOK.md before you build. Skip the planning: the user approved this plan. Keep the approved words.

## The whole story

${board.look ? `Main look: ${board.look}. ` : ""}Size: ${state.width} × ${state.height}. Length: ${state.duration}s.

${scenes
  .map(
    (s, i) =>
      `${i + 1}. ${s.id} (${times(s)}${s.look ? `, ${s.look}` : ""})${own.includes(s) ? " **yours**" : ""}: ${short(s.show || s.say, 160)}`
  )
  .join("\n")}

## Before and after your part

${beside(scenes[at - 1], "Just before")}

${beside(scenes[at + own.length], "Just after")}

Carry something across: a shape, a colour, a direction or a position.

## Shared notes from the lead

${shared.trim() || "There are none. Take the colours and the font from the main look."}

## Your scenes

Where a scene has commands, run them in this folder before you draw anything, and fill in the words where it says …. Read all that \`looks show\` prints. If you have the show_look, add_shot and add_effect tools instead, use them with the same values.

${own
  .map((s, i) =>
    [
      `### Scene ${at + i + 1}: ${s.id}`,
      "",
      `- Clip: id="p${n}-${s.id}" data-start="${s.start}" data-duration="${s.duration}" (until ${round(s.start + s.duration)}s)`,
      ...(s.look ? [`- Look: ${s.look}`] : []),
      `- Show: ${s.show || "not described, so choose a picture for the words"}`,
      `- ${s.voice ? `Said from ${s.voice.start}s` : "Words, no voice"}: ${s.say || "nothing"}`,
      ...(s.use ? [`- Made with: ${s.use.join(", ")}`] : []),
      ...(run[i].length ? ["- Run first:", "", "```sh", ...run[i], "```"] : []),
      ...(s.words?.length
        ? [
            "",
            `Word times (${voiceover.wordTimes ?? "estimated"}), as [word, start, end]:`,
            "",
            JSON.stringify(s.words),
          ]
        : []),
      "",
    ].join("\n")
  )
  .join("\n")}
## When it is built

1. Run \`review --at …\` in this folder, or use the review_video tool, with moments between ${from} and ${to}. It looks only at your part. Open every image, fix what is wrong or weak and look once more.
2. Run \`parts done\` in this folder. It checks the part and puts it in the video. Fix what it names and run it again until it says that your part is joined.
3. Reply in two sentences: what your part shows, and anything that could not be made.
`
}
const taskOf = (dir, part, count) =>
  `Build ${part.label.toLowerCase()} of this video, part ${part.n} of ${count}, from ${part.from}s to ${part.to}s. Work only inside the folder ${dir} and never touch files outside it: it is a complete video folder with everything you need. First read brief.md there from start to end. It has your scenes, their exact times, the commands to run, the shared notes and the rules. Build the scenes in the index.html of that folder, run \`review\` there, open the images and fix what you find. Then run \`parts done\` in that folder and repeat it until it says that your part is joined. Reply in two sentences: what your part shows, and anything that could not be made. Don't delegate this.`

// ---- split -----------------------------------------------------------------

// `shortest` raises the length from which a video is divided, in seconds.
async function split(dir, { board, voiceover, shortest = 0 } = {}) {
  dir = await fs.realpath(resolve(dir))
  if (partOf((await open(dir).catch(() => null))?.stage ?? { attrs: {} }).n)
    throw Error(
      "This folder is one part of a video, and a part can’t be split again. Build it, then run `parts done` here."
    )
  if (!board || !voiceover) {
    const now = await require("./storyboard.cjs").status(dir)
    if (!now)
      throw Error(
        "There is no readable storyboard in edit/storyboard.json here. Run this in the video's folder, after the storyboard is approved."
      )
    if (!now.approved)
      throw Error(
        "The times in edit/voiceover.json are missing or belong to an earlier storyboard. Run `voice make` in the video's folder (or use the make_voiceover tool), then `parts split` again."
      )
    board = now.board
    voiceover = JSON.parse(
      await fs.readFile(join(dir, "edit/voiceover.json"), "utf8")
    )
  }
  const { scenes } = voiceover
  // Parts that were started earlier are finished, not thrown away.
  const short =
    voiceover.duration < shortest && !(await exists(join(dir, folder)))
  const groups = scenes?.length && !short ? group(scenes) : []
  if (!groups.length) {
    if (await exists(join(dir, folder)))
      await locked(dir, async () => {
        for (const name of await fs.readdir(join(dir, folder)))
          if (!name.startsWith("lock"))
            await fs.rm(join(dir, folder, name), {
              recursive: true,
              force: true,
            })
      })
    return {
      parts: [],
      text: `Build this one yourself. It has ${scenes?.length ?? 0} scene${scenes?.length === 1 ? "" : "s"} and lasts ${voiceover.duration}s, which is too short to divide. Nothing was created.`,
    }
  }
  return locked(dir, async () => {
    const before = await readState(dir)
    const look = String(board.look ?? "").replace(/^[#\s]+/, "")
    const { bg } = look
      ? await require("./looks.cjs")
          .palette(look)
          .catch(() => ({}))
      : {}
    const state = {
      width: voiceover.width,
      height: voiceover.height,
      duration: voiceover.duration,
      background: bg || "#000000",
      title: board.title || "",
      base: before?.base ?? null,
      parts: groups.map(([from, to], i) => {
        const own = scenes.slice(from, to)
        const n = i + 1
        const part = {
          n,
          label: labelOf(from, to),
          from: own[0].start,
          to:
            to < scenes.length
              ? round(own.at(-1).start + own.at(-1).duration)
              : voiceover.duration,
          scenes: own.map(({ id, start, duration }) => ({
            id,
            start,
            duration,
          })),
          audio: (voiceover.audio ?? []).filter((tag) =>
            own.some((s) => tag.includes(`id="voice-${s.id}"`))
          ),
        }
        // Everything that would make its agent build something else.
        part.key = hash(
          JSON.stringify([
            part,
            own,
            voiceover.width,
            voiceover.height,
            board.look,
          ])
        )
        return part
      }),
    }
    const was = (part) => before?.parts.find((p) => p.key === part.key)
    const notes = []
    const html = await page(dir)
    const current = html && hash(html)
    const changed = state.parts.some((part) => !was(part))
    if (!before || changed) {
      // The old cut makes way for the new one. Keep a copy of what was there.
      if (before?.base && current && current !== before.base) {
        await atomic(join(dir, folder, "before.html"), html)
        notes.push(
          `index.html was changed since the last join. The new join replaces it. A copy is in ${folder}/before.html.`
        )
      }
      state.base = current || null
    }
    for (const old of before?.parts ?? [])
      if (!state.parts.some((p) => p.key === old.key))
        for (const name of [
          String(old.n),
          `files-${old.n}.json`,
          `done/${old.n}.html`,
        ])
          await fs.rm(join(dir, folder, name), { recursive: true, force: true })
    const shared = await fs
      .readFile(join(dir, "edit/shared.md"), "utf8")
      .catch(() => "")
    if (!shared.trim())
      notes.push(
        "edit/shared.md is missing, so the parts may not match. Write the colours, fonts and recurring things in it and run `parts split` again before you hand out the work."
      )
    const parts = []
    for (const part of state.parts) {
      const at = join(dir, folder, String(part.n))
      const old = was(part)
      const own = await page(at)
      if (old?.done && (await exists(finished(dir, part.n))))
        part.done = old.done
      // Work that was started goes on, and only the length can differ.
      const fresh = !old || !own
      if (fresh) await fs.rm(at, { recursive: true, force: true })
      await fs.mkdir(at, { recursive: true })
      if (fresh)
        await fs.rm(join(dir, folder, `files-${part.n}.json`), { force: true })
      await supply(dir, part.n)
      await fs.mkdir(join(at, `edit/part-${part.n}`), { recursive: true })
      for (const src of libraries)
        await copy(join(kit, "lib", basename(src)), join(at, src))
      if (fresh) await atomic(join(at, "index.html"), skeleton(state, part))
      else if (before.duration !== state.duration) {
        const cut = await open(at).catch(() => null)
        const spot = cut?.stage.at.startTag.attrs["data-duration"]
        if (spot)
          await atomic(
            join(at, "index.html"),
            own.slice(0, spot.startOffset) +
              `data-duration="${state.duration}"` +
              own.slice(spot.endOffset)
          )
      }
      await atomic(
        join(at, "brief.md"),
        brief({ state, part, board, voiceover, shared })
      )
      parts.push({
        n: part.n,
        label: part.label,
        dir: at,
        from: part.from,
        to: part.to,
        scenes: part.scenes.map((s) => s.id),
        task: taskOf(at, part, state.parts.length),
        ...(part.done && { done: true }),
        ...(!fresh && !part.done && { started: true }),
      })
    }
    await atomic(stateFile(dir), state)
    const waiting = parts.filter((p) => !p.done)
    const text = [
      waiting.length
        ? `The video is divided into ${parts.length} parts. Give each one to its own agent, all at the same time. Use the part's name as the public name of the agent, and hand over its assignment as it is.`
        : `All ${parts.length} parts were finished before, and their scenes didn’t change. Run \`parts join\`.`,
      ...parts.map((p) =>
        p.done
          ? `${p.label}\nAlready finished. Nobody needs to build it again.`
          : `${p.label}\nFolder: ${p.dir}${p.started ? "\nSomeone started this part. The agent goes on from there." : ""}\nAssignment: ${p.task}`
      ),
      ...notes,
      ...(waiting.length
        ? [
            "When all of them are back, run `parts join` in the video's folder. Don't change index.html before that.",
          ]
        : []),
    ].join("\n\n")
    return { parts, text }
  })
}

// ---- Reading a finished part -----------------------------------------------

const engines = ["cuts.js", "shots.js", "effects.js"].map(
  (name) => "edit/lib/" + name
)
const transition = (attrs) =>
  !!catalogue.find((s) => s.name === attrs["data-shot"])?.transition
const quote = (ids) =>
  list(ids.slice(0, 8).map((id) => `"${id}"`)) +
  (ids.length > 8 ? ` and ${ids.length - 8} more` : "")

// Mistakes in the code that only show up in the export, or in another part.
const timers = [
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "requestIdleCallback",
]
function inspect(code, { module, where, line }) {
  const problems = []
  let tree
  try {
    tree = tools("acorn").parse(code, {
      ecmaVersion: "latest",
      sourceType: module ? "module" : "script",
    })
  } catch (error) {
    return {
      problems: [
        `${where} has a mistake${line ? ` in line ${line + error.loc.line - 1} of index.html` : ""}: ${error.message.replace(/ \(\d+:\d+\)$/, "")}.`,
      ],
      names: new Set(),
    }
  }
  const names = new Set()
  const bad = new Set()
  ;(function visit(node) {
    if (!node || typeof node !== "object") return
    if (Array.isArray(node)) return node.forEach(visit)
    const object = node.object?.name
    const property = node.property?.name ?? node.property?.value
    if (node.type === "MemberExpression") {
      if (object) names.add(object)
      if (object === "Math" && property === "random") bad.add("Math.random()")
      if (object === "Date") bad.add("Date")
      if (object === "performance" && property === "now")
        bad.add("performance.now()")
      if (/^(?:window|globalThis|self)$/.test(object)) {
        if (timers.includes(property)) bad.add(property + "()")
        if (property === "document") names.add("window.document")
      }
      if (object === "anime" && property === "engine") bad.add("anime.engine")
    }
    if (/^(?:Call|New)Expression$/.test(node.type) && node.callee.name) {
      const { name } = node.callee
      names.add(name)
      if (timers.includes(name)) bad.add(name + "()")
      if (name === "Date") bad.add("Date")
    }
    if (node.type === "VariableDeclarator" && node.init?.name) {
      names.add(node.init.name)
      if (node.init.name === "Math" && /"random"/.test(JSON.stringify(node.id)))
        bad.add("Math.random()")
    }
    for (const [key, value] of Object.entries(node))
      if (key !== "type" && value && typeof value === "object") visit(value)
  })(tree.body)
  if (bad.size)
    problems.push(
      `${where} uses ${list([...bad])}. Frames are drawn out of order, so take every value from the timeline, and random ones from \`seeded(7)\`.`
    )
  return { problems, names }
}

// Rules for the page itself can't come along: the other parts share that page.
const wholePage =
  /^(?:html|body|:root|(?:html\s+)?(?:body\s+)?(?:>\s*)?(?:div)?(?:#root|\[data-composition-id(?:=["']?root["']?)?\])|html\s*>?\s*body)$/i
const passedOn =
  /^(?:--.*|color|font(?:-.*)?|letter-spacing|line-height|text-(?:align.*|transform|indent|rendering|wrap.*|shadow)|word-(?:spacing|break)|overflow-wrap|white-space.*|direction|hyphens|quotes|tab-size|list-style.*|fill.*|stroke.*|-webkit-(?:font-smoothing|text-.*)|-moz-osx-font-smoothing|visibility|color-scheme|-webkit-text-size-adjust)$/i
const harmless =
  /^(?:margin.*|padding.*|position|width|height|(?:min|max)-(?:width|height)|overflow(?:-[xy])?|inset|top|left|box-sizing|user-select|-webkit-user-select)$/i
// Inside @scope a plain selector looks below a clip only. This lets it match
// the clip itself too, and what is around it, without counting for more.
function reach(selector) {
  if (/:scope\b|&/.test(selector)) return selector
  const parts = tools("css-tree")
    .parse(selector, { context: "selector", positions: true })
    .children.toArray()
  // Pseudo-elements come last.
  const last = parts.findLastIndex((x) => x.type === "Combinator")
  const before = parts
    .slice(last + 1)
    .find(
      (x) =>
        x.type === "PseudoElementSelector" ||
        (x.type === "PseudoClassSelector" &&
          /^(?:before|after|first-line|first-letter)$/i.test(x.name))
    )
  const spot = before?.loc.start.offset ?? parts.at(-1).loc.end.offset
  return selector.slice(0, spot) + ":where(:scope, *)" + selector.slice(spot)
}
const same = (text) => text.replace(/\s+/g, " ").trim().toLowerCase()

function styles(sources, { n, background, problems }) {
  const postcss = tools("postcss")
  const trees = []
  for (const { text, line } of sources)
    try {
      trees.push(postcss.parse(text))
    } catch (error) {
      problems.push(
        `Your CSS has a mistake in line ${line + error.line - 1} of index.html: ${error.reason}.`
      )
    }
  const outside = new Set()
  const shared = []
  const renamed = new Map()
  const scoped = []
  for (const tree of trees) {
    tree.walkAtRules((rule) => {
      const kind = rule.name.toLowerCase()
      if (kind === "import")
        problems.push(
          `Your CSS has "@import ${rule.params}". Put that CSS in the <style> of index.html instead.`
        )
      if (kind === "charset" || kind === "import") return rule.remove()
      if (/^(?:-webkit-)?keyframes$/.test(kind)) {
        // Names of keyframes count for the whole page.
        const old = rule.params.replace(/^["']|["']$/g, "")
        const name = old.startsWith(`p${n}-`) ? old : `p${n}-${old}`
        renamed.set(old, name)
        rule.params = name
      }
      if (
        /^(?:(?:-webkit-)?keyframes|font-face|property|counter-style|font-feature-values|font-palette-values)$/.test(
          kind
        )
      ) {
        const text = rule.toString()
        const get = (prop) =>
          same(rule.nodes?.find((d) => d.prop === prop)?.value ?? "")
        shared.push({
          text,
          id:
            kind === "font-face"
              ? [
                  kind,
                  get("font-family").replace(/["']/g, ""),
                  get("font-weight"),
                  get("font-style"),
                  get("unicode-range"),
                ].join("|")
              : kind + "|" + rule.params,
        })
        rule.remove()
      }
    })
    tree.walkRules((rule) => {
      if (/keyframes$/i.test(rule.parent?.name ?? "")) return
      const own = rule.selectors.filter((s) => !wholePage.test(s.trim()))
      if (own.length === rule.selectors.length || rule.parent?.type === "rule")
        return
      const pageRule = rule.clone({ nodes: [] })
      pageRule.selector = ":where(:scope)"
      rule.each((node) => {
        if (node.type !== "decl") return
        const { prop, value } = node
        const html = rule.selectors.some((s) => /^(?:html|:root)$/i.test(s))
        if (html && /^font(?:-size)?$/i.test(prop)) outside.add(prop)
        else if (passedOn.test(prop)) pageRule.append(node.clone())
        else if (
          !harmless.test(prop) &&
          !(/^background/.test(prop) && same(value) === same(background))
        )
          outside.add(prop)
      })
      if (pageRule.nodes.length) rule.before(pageRule)
      const nested = rule.nodes.filter(
        (node) => node.type === "rule" || node.type === "atrule"
      )
      if (own.length) rule.selectors = own
      else if (nested.length) {
        rule.each((node) => {
          if (node.type === "decl") node.remove()
        })
      } else rule.remove()
    })
    tree.walkRules((rule) => {
      for (let up = rule.parent; up; up = up.parent)
        if (up.type === "rule" || /keyframes$|^scope$/i.test(up.name ?? ""))
          return
      try {
        rule.selectors = rule.selectors.map(reach)
      } catch {
        problems.push(`The CSS selector "${rule.selector}" has a mistake.`)
      }
    })
    scoped.push(tree)
  }
  if (outside.size)
    problems.push(
      `Your CSS sets ${list([...outside])} on #root, html or body, which all parts share. Set it on your clips instead, such as a background on .clip or on #p${n}-….`
    )
  const rename = (value) => {
    for (const [old, name] of renamed)
      value = value.replace(
        new RegExp(
          `(?<![\\w-])${old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`,
          "g"
        ),
        () => name
      )
    return value
  }
  for (const tree of scoped)
    tree.walkDecls(/^(?:-webkit-)?animation(?:-name)?$/i, (decl) => {
      decl.value = rename(decl.value)
    })
  for (const tree of scoped)
    tree.walkComments((comment) => {
      if (comment.text === hint) comment.remove()
    })
  const css = scoped
    .map((tree) => tree.toString().trim())
    .filter(Boolean)
    .join("\n")
  return {
    shared,
    rename,
    css: css && `@scope ([data-in-part="${n}"]) {\n${css}\n}`,
  }
}

const inlineText = (el) =>
  (el.node.childNodes ?? []).map((c) => c.value ?? "").join("")
const local = (src) =>
  src
    .trim()
    .replace(/^\.\//, "")
    .replace(/[?#].*$/, "")
const remote = (src) => /^(?:[a-z][\w+.-]*:|\/)/i.test(src.trim())

// Takes a part to pieces and says everything that is wrong with it at once.
async function take(dir, state, part, html) {
  const { n, from, to } = part
  const at = join(dir, folder, String(n))
  const problems = []
  const fail = () => ({ part, problems })
  const { parse } = await import("parse5")
  const all = []
  ;(function visit(node, parents) {
    if (node.attrs)
      all.push({
        node,
        parents,
        tag: node.tagName,
        attrs: Object.fromEntries(node.attrs.map((a) => [a.name, a.value])),
        at: node.sourceCodeLocation,
      })
    for (const child of node.childNodes ?? []) visit(child, [...parents, node])
  })(parse(html, { sourceCodeLocationInfo: true }), [])
  const stage = all.find((el) => "data-composition-id" in el.attrs)
  if (!stage) {
    problems.push(
      `index.html has no #root with data-composition-id="root". Put the stage back as brief.md describes, with data-part="${n}".`
    )
    return fail()
  }
  if (!stage.at?.endTag) {
    problems.push(
      "An element inside #root isn't closed, so #root never ends. Add the missing end tag."
    )
    return fail()
  }
  for (const [name, value] of Object.entries({
    id: "root",
    "data-composition-id": "root",
    "data-width": state.width,
    "data-height": state.height,
    "data-duration": state.duration,
    "data-part": n,
  }))
    if (stage.attrs[name] !== String(value))
      problems.push(
        `#root has ${name}="${stage.attrs[name] ?? ""}". Set it back to ${name}="${value}".`
      )

  const isCode = (el) => el.tag === "style" || el.tag === "script"
  const inStage = all.filter((el) => el.parents.includes(stage.node))
  const direct = inStage.filter((el) => el.parents.at(-1) === stage.node)
  const loose = all.filter(
    (el) =>
      el.at &&
      el.parents.at(-1)?.tagName === "body" &&
      el !== stage &&
      !isCode(el)
  )
  for (const el of loose)
    problems.push(
      `<${el.tag}${el.attrs.id ? ` id="${el.attrs.id}"` : ""}> is outside #root. Move it into one of your clips.`
    )
  for (const el of all)
    if (el.tag === "link" && /stylesheet/i.test(el.attrs.rel ?? ""))
      problems.push(
        `<link href="${el.attrs.href}"> can’t be joined. Put its CSS in a <style> in index.html.`
      )

  // ---- Clips
  const clips = direct.filter((el) => !isCode(el))
  const time = (el, name) =>
    /^\d*\.?\d+$/.test((el.attrs[name] ?? "").trim())
      ? Number(el.attrs[name])
      : NaN
  const say = (el) =>
    `<${el.tag}${el.attrs.id ? ` id="${el.attrs.id}"` : ""}${!el.attrs.id && el.attrs.class ? ` class="${el.attrs.class}"` : ""}>`
  const timed = inStage
    .filter((el) => "data-start" in el.attrs || clips.includes(el))
    .map((el) => ({
      ...el,
      start: time(el, "data-start"),
      length: time(el, "data-duration"),
      track: Number(el.attrs["data-track-index"]) || 0,
      top: clips.includes(el),
    }))
  const voices = part.audio.map((tag) => ({
    tag,
    id: tag.match(/ id="([^"]*)"/)[1],
    attrs: Object.fromEntries(
      [...tag.matchAll(/ ([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])
    ),
  }))
  const voiceOf = (el) => voices.find((v) => v.id === el.attrs.id)
  for (const { tag, id, attrs } of voices) {
    const found = clips.filter((el) => el.attrs.id === id)
    if (
      found.length !== 1 ||
      found[0].tag !== "audio" ||
      Object.keys({ ...attrs, ...found[0].attrs }).some(
        (key) => attrs[key] !== found[0].attrs[key]
      )
    )
      problems.push(
        `The approved voice line ${id} ${found.length ? "was changed" : "is missing"}. Put exactly this directly inside #root, once: ${tag}`
      )
  }
  for (const el of timed) {
    if (voiceOf(el)) continue
    const name = say(el)
    if (el.top && !el.attrs.id) {
      problems.push(
        `${name} directly inside #root has no id. Make it a clip: class="clip", an id that starts with p${n}-, data-start, data-duration and data-track-index.`
      )
      continue
    }
    if (!(el.start >= 0) || !(el.length > 0)) {
      problems.push(
        `${name} needs data-start and data-duration as plain numbers in seconds.`
      )
      continue
    }
    if (el.top && !el.at.endTag && !["img", "input"].includes(el.tag))
      problems.push(`${name} isn't closed. Add </${el.tag}>.`)
    const end = round(el.start + el.length)
    const sound = el.tag === "audio"
    const crossing = el.start >= from - early - close && end > from
    if (el.start < from - close && !(crossing && (sound || el.top)))
      problems.push(
        `${name} starts at ${el.start}s, before your part. Your part starts at ${from}s. Times are times of the whole video.${n > 1 ? ` Only a transition over the cut at ${from}s may start up to ${early}s earlier.` : ""}`
      )
    const last = sound ? Math.min(state.duration, to + ringing) : to
    if (end > last + close)
      problems.push(
        `${name} ends at ${end}s, after your part. End it at ${to}s: data-duration="${round(to - el.start)}".`
      )
  }

  // ---- Ids
  const wrong = inStage
    .filter(
      (el) =>
        el.attrs.id &&
        !isCode(el) &&
        !voiceOf(el) &&
        !el.attrs.id.startsWith(`p${n}-`)
    )
    .map((el) => el.attrs.id)
  if (wrong.length)
    problems.push(
      `These ids must start with p${n}-: ${quote([...new Set(wrong)])}. Rename them, also where your CSS, your script, url(#…) and href="#…" use them.`
    )
  const ids = inStage.map((el) => el.attrs.id).filter(Boolean)
  const twice = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))]
  if (twice.length)
    problems.push(
      `These ids are used more than once: ${quote(twice)}. Give every element its own id.`
    )

  // ---- Scenes
  const filled = (el) =>
    /^(?:video|img|canvas|svg)$/.test(el.tag) ||
    (el.node.childNodes ?? []).some(
      (c) =>
        (c.tagName && c.tagName !== "style" && c.tagName !== "script") ||
        c.value?.trim()
    )
  const shown = timed.filter(
    (el) =>
      el.top &&
      el.tag !== "audio" &&
      el.start >= 0 &&
      el.length > 0 &&
      !transition(el.attrs) &&
      filled(el)
  )
  for (const scene of part.scenes) {
    const end = round(scene.start + scene.duration)
    const its = `Scene "${scene.id}" lasts from ${scene.start}s to ${end}s`
    const own = clips.find((el) => el.attrs.id === `p${n}-${scene.id}`)
    if (!shown.some((el) => Math.abs(el.start - scene.start) <= close)) {
      problems.push(
        own && !filled(own)
          ? `${its}, but its clip p${n}-${scene.id} is empty. Put the scene in it.`
          : `${its}, but no visible clip starts at ${scene.start}s. Give it one: id="p${n}-${scene.id}" data-start="${scene.start}" data-duration="${scene.duration}".`
      )
      continue
    }
    let reached = scene.start
    for (const el of shown.toSorted((a, b) => a.start - b.start))
      if (el.start <= reached + close)
        reached = Math.max(reached, el.start + el.length)
    if (reached < end - close)
      problems.push(
        `${its}, but nothing is on screen from ${round(reached)}s. Make a clip last until ${end}s.`
      )
  }

  // ---- Styles
  const fonts = new Set()
  let effectFonts = ""
  const css = []
  for (const el of all.filter((el) => el.tag === "style")) {
    const text = inlineText(el)
    // The engines leave these for the export, which embeds the fonts.
    if ("data-shots-fonts" in el.attrs)
      for (const [, name] of text.matchAll(/font-family: "([^"]+)"/g))
        fonts.add(name)
    else if ("data-effects-fonts" in el.attrs)
      effectFonts = html.slice(el.at.startOffset, el.at.endOffset)
    else if (same(text) !== same(baseStyle(state)))
      css.push({
        line: el.at.startTag.endLine,
        text: el.attrs.media ? `@media ${el.attrs.media} {${text}\n}` : text,
      })
  }
  const style = styles(css, {
    n,
    background: state.background,
    problems,
  })

  // ---- Scripts
  const code = []
  const modules = []
  const sources = []
  const imports = {}
  for (const el of all.filter((el) => el.tag === "script")) {
    const type = (el.attrs.type ?? "").toLowerCase()
    const text = inlineText(el)
    if (el.attrs.src !== undefined) {
      const { src } = el.attrs
      const path = local(src)
      if (remote(src))
        problems.push(
          `<script src="${src}"> needs the network. Copy the library to edit/part-${n}/ and use that file.`
        )
      else if (type === "module")
        problems.push(
          `<script type="module" src="${src}"> can’t be joined. Put its code in a <script type="module"> in index.html.`
        )
      else {
        if (!sources.includes(path)) sources.push(path)
        const known =
          /^edit\/fx\//.test(path) ||
          (path.startsWith("edit/lib/") &&
            (await exists(join(kit, "lib", basename(path)))))
        const own = known
          ? null
          : await fs.readFile(join(at, path), "utf8").catch(() => null)
        // A library someone else wrote is too long to be a scene.
        if (own && own.length < 60000) {
          const found = inspect(own, { where: path })
          problems.push(...found.problems)
          if (["document", "anime", "motion"].some((x) => found.names.has(x)))
            problems.push(
              `${path} works on the page, so it could change other parts. Move its code into the <script> in index.html.`
            )
        }
      }
    } else if (type === "importmap") {
      try {
        Object.assign(imports, JSON.parse(text).imports)
      } catch {
        problems.push(
          "The import map isn't valid JSON. Copy it from the playbook."
        )
      }
    } else if (type === "module") {
      const where = "Your module script"
      const found = inspect(text, {
        module: true,
        where,
        line: el.at.startTag.endLine,
      })
      problems.push(...found.problems)
      if (found.names.has("anime") || found.names.has("motion"))
        problems.push(
          "Your module script uses the timeline. Do that in a plain <script>, and use the module only for scene3d."
        )
      if (text.trim()) modules.push(text)
    } else if (!type || /^(?:text|application)\/javascript$/.test(type)) {
      if (
        /^window\.__timelines\s*=\s*window\.__timelines\s*\|\|\s*\{\s*\}\s*;?$/.test(
          text.trim()
        ) ||
        !text.trim()
      )
        continue
      const found = inspect(text, {
        where: "Your script",
        line: el.at.startTag.endLine,
      })
      problems.push(...found.problems)
      if (/__timelines/.test(text) && !found.names.has("motion"))
        problems.push(
          "Your script sets window.__timelines without motion(). Animate with one anime.js timeline and end with: window.__timelines = { root: motion(tl) }"
        )
      if (found.names.has("window.document"))
        problems.push(
          "Your script uses window.document, which reaches other parts. Write document."
        )
      code.push(text.replace(/^\n+|\s+$/g, ""))
    } else
      problems.push(
        `<script type="${type}"> can’t be joined. Put that data in your plain <script>.`
      )
  }
  if (code.length && !problems.length) {
    const found = inspect(
      `((motion, document) => {\n${code.join("\n;\n")}\n})`,
      {
        where: "Your scripts together",
      }
    )
    problems.push(...found.problems)
  }

  // ---- Files
  const used = await inputs(at, html)
  const missing = new Set(used.missing)
  // Pictures and fonts in CSS aren't counted there.
  for (const text of [
    ...css.map(({ text }) => text),
    ...all.map((el) => el.attrs.style).filter(Boolean),
  ])
    for (const [, , raw] of text
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi)) {
      if (remote(raw) || raw.trim().startsWith("#")) continue
      let name = local(raw)
      try {
        name = decodeURIComponent(name)
      } catch {}
      if (!(await exists(join(at, name)))) missing.add(name)
    }
  for (const name of missing)
    problems.push(
      `index.html uses ${name}, but that file isn't in this folder. Add it or take the reference out.`
    )
  if (problems.length) return fail()

  // ---- The clips as they were written, without their styles and scripts
  const pieces = clips.map((el) => {
    const { startOffset, endOffset } = el.at
    const name = startOffset + 1 + el.tag.length
    const mark =
      el.tag === "audio"
        ? []
        : [{ from: name, to: name, text: ` data-in-part="${n}"` }]
    const edits = inStage
      .filter((inner) => inner.parents.includes(el.node) && isCode(inner))
      .map((inner) => ({
        from: inner.at.startOffset,
        to: inner.at.endOffset,
        text: "",
      }))
      .concat(mark)
    for (const inner of [
      el,
      ...inStage.filter((i) => i.parents.includes(el.node)),
    ])
      if (/animation/.test(inner.attrs.style ?? "")) {
        const spot = inner.at.attrs?.style ?? inner.at.startTag?.attrs?.style
        const source = spot && html.slice(spot.startOffset, spot.endOffset)
        if (source)
          edits.push({
            from: spot.startOffset,
            to: spot.endOffset,
            text: source.replace(
              /animation(?:-name)?\s*:[^;"']*/gi,
              style.rename
            ),
          })
      }
    return {
      startOffset,
      endOffset,
      edits,
      timed: timed
        .filter((t) => t.node === el.node || t.parents.includes(el.node))
        .map((t) => ({
          fixed: !!voiceOf(t),
          start: t.start,
          end: t.start + t.length,
          track: t.track,
          tag: t.at.startTag ?? t.at,
          name: t.tag,
        })),
    }
  })
  return {
    part,
    problems,
    html,
    pieces,
    style,
    fonts,
    effectFonts,
    code,
    modules,
    imports,
    sources,
    files: used.files,
  }
}

// ---- The whole page --------------------------------------------------------

// Clips of different parts that meet in time can't share a row.
function rows(taken) {
  const placed = taken.flatMap(({ part, pieces }) =>
    pieces.flatMap((piece) =>
      piece.timed.map((clip) => ({ clip, piece, n: part.n }))
    )
  )
  const meet = (a, b) =>
    a.clip.start < b.clip.end - 0.001 && b.clip.start < a.clip.end - 0.001
  for (const one of placed) {
    if (one.clip.fixed) continue
    const near = placed.filter((other) => other !== one && meet(one, other))
    const { clip, piece } = one
    // The later part moves, and a voice line never does.
    if (
      !near.some(
        (o) =>
          o.n !== one.n &&
          o.clip.track === clip.track &&
          (o.n < one.n || o.clip.fixed)
      )
    )
      continue
    const full = new Set(near.map((o) => o.clip.track))
    while (full.has(clip.track)) clip.track++
    const spot = clip.tag.attrs?.["data-track-index"]
    const text = `data-track-index="${clip.track}"`
    const after = clip.tag.startOffset + 1 + clip.name.length
    piece.edits.push(
      spot
        ? { from: spot.startOffset, to: spot.endOffset, text }
        : { from: after, to: after, text: " " + text }
    )
  }
}
const written = (html, { startOffset, endOffset, edits }) => {
  for (const { from, to, text } of edits.toSorted((a, b) => b.from - a.from)) {
    html = html.slice(0, from) + text + html.slice(to)
    endOffset += text.length - (to - from)
  }
  return html.slice(startOffset, endOffset)
}
const unique = (items) => [...new Set(items)]
const inTag = (code) => code.replace(/<\/(?=script)/gi, "<\\/")

function build(state, taken) {
  rows(taken)
  const seen = new Set()
  const shared = taken.flatMap(({ style }) =>
    style.shared.filter(
      ({ text }) => !seen.has(same(text)) && seen.add(same(text))
    )
  )
  const css = [
    ...(shared.length
      ? [
          `    <style data-parts-shared>\n${shared.map((s) => s.text).join("\n")}\n    </style>\n`,
        ]
      : []),
    ...taken
      .filter((t) => t.style.css)
      .map(
        (t) =>
          `    <style data-part-style="${t.part.n}">\n${t.style.css}\n    </style>\n`
      ),
  ]
  const imports = Object.assign({}, ...taken.map((t) => t.imports))
  const sources = unique([...libraries, ...taken.flatMap((t) => t.sources)])
  const script = (src) => `    <script src="${src}"></script>\n`
  const fonts = unique(taken.flatMap((t) => [...t.fonts]))
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
${baseStyle(state)}    </style>
${css.join("")}${
    Object.keys(imports).length
      ? `    <script type="importmap">\n${JSON.stringify({ imports }, null, 2)}\n    </script>\n`
      : ""
  }  </head>
  <body>
${stageTag(state)}
${taken
  .map(
    (t) =>
      `      <!-- ${t.part.label} -->\n` +
      t.pieces.map((p) => "      " + written(t.html, p) + "\n").join("")
  )
  .join("")}    </div>
${
  fonts.length
    ? `    <style data-shots-fonts>\n${fonts.map((name, i) => `      .shot-font-${i + 1} { font-family: "${name}" }\n`).join("")}    </style>\n`
    : ""
}${
    taken
      .find((t) => t.effectFonts)
      ?.effectFonts.replace(/^/, "    ")
      .concat("\n") ?? ""
  }${sources
    .filter((src) => !engines.includes(src))
    .map(script)
    .join("")}${taken
    .filter((t) => t.code.length)
    .map(
      (t) =>
        `    <script data-part-script="${t.part.n}">\nmotion.part(${t.part.n}, (motion, document) => {\n${t.code.join("\n;\n")}\n})\n    </script>\n`
    )
    .join("")}    <script>
      window.__timelines = { root: motion(motion.parts) }
    </script>
${engines
  .filter((src) => sources.includes(src))
  .map(script)
  .join("")}${taken
    .flatMap((t) =>
      t.modules.map(
        (code) =>
          `    <script type="module" data-part-script="${t.part.n}">\nconst { document } = window.motion.part(${t.part.n})\n${inTag(code)}\n    </script>\n`
      )
    )
    .join("")}  </body>
</html>
`
}

// What two parts disagree about. The one that comes last has to give way.
function clashes(taken, own) {
  const problems = []
  for (const other of taken) {
    if (other === own) continue
    for (const a of own.style.shared)
      for (const b of other.style.shared)
        if (a.id === b.id && same(a.text) !== same(b.text))
          problems.push(
            `${other.part.label} already has another ${a.id.startsWith("font-face") ? `font called ${a.id.split("|")[1]}` : `@${a.id.replace("|", " ")}`}. Give yours another name, such as one that starts with p${own.part.n}-.`
          )
    for (const [name, path] of Object.entries(own.imports))
      if (other.imports[name] && other.imports[name] !== path)
        problems.push(
          `${other.part.label} maps the import "${name}" to ${other.imports[name]}. Use that file too.`
        )
  }
  return problems
}

// Which files a part brings along, and where one is in the way of another.
async function luggage(dir, taken) {
  const { n } = taken.part
  const at = join(dir, folder, String(n))
  const notes = await fs
    .readFile(join(dir, folder, `files-${n}.json`), "utf8")
    .then(JSON.parse)
    .catch(() => ({}))
  const own = `edit/part-${n}/`
  const names = unique([
    ...taken.files,
    ...(await walk(at, own.slice(0, -1))).map(([path]) => path),
  ])
  const problems = []
  const copies = []
  for (const name of names) {
    const from = join(at, name)
    const to = join(dir, name)
    // The kit's own files are the same for everyone.
    const lib = join(kit, "lib", basename(name))
    if (name.startsWith("edit/lib/") && (await exists(lib))) {
      copies.push([lib, to])
      continue
    }
    const there = await exists(to)
    const same = async () =>
      (await digest(from)) === (await digest(await fs.realpath(to)))
    if (!there) copies.push([from, to])
    // A shared file this part only has a copy of. The video's own one counts.
    else if (
      notes[name]?.[1] === stamp(await fs.stat(from)) ||
      name.startsWith("edit/fx/") ||
      (await same())
    )
      continue
    else if (name.startsWith(own)) copies.push([from, to])
    else
      problems.push(
        `${name} is different in the video. Save yours as ${own}${basename(name)}, use that path in index.html and leave the shared file alone.`
      )
  }
  return { problems, copies }
}

const asks = (problems) =>
  problems.map((problem, i) => `${i + 1}. ${problem}`).join("\n")
const labels = (parts) => list(parts.map((p) => p.label))

// Puts parts in the video's page, unless someone else changed that page.
async function publish(dir, state, taken, replace) {
  const html = await page(dir)
  if (html && hash(html) !== state.base) {
    if (!replace) return false
    await atomic(join(dir, folder, "before.html"), html)
  }
  const next = build(state, taken)
  await atomic(join(dir, "index.html"), next)
  state.base = hash(next)
  return true
}
const carry = async (copies) => {
  for (const [from, to] of copies) await copy(from, to)
}
// The parts that finished before, as they were then.
async function earlier(dir, state, except) {
  const found = []
  for (const part of state.parts) {
    if (!part.done || part.n === except) continue
    const html = await fs
      .readFile(finished(dir, part.n), "utf8")
      .catch(() => null)
    const taken = html && (await take(dir, state, part, html))
    if (taken && !taken.problems.length) found.push(taken)
  }
  return found
}
const inOrder = (taken) => taken.toSorted((a, b) => a.part.n - b.part.n)

// ---- done ------------------------------------------------------------------

async function done(partDir) {
  const failed = (problems) => ({
    ok: false,
    problems,
    text: `Not joined yet. Fix ${problems.length === 1 ? "this" : `these ${problems.length} things`} and run \`parts done\` again:\n${asks(problems)}`,
  })
  const at = await fs.realpath(resolve(partDir)).catch(() => resolve(partDir))
  const dir = resolve(at, "../../..")
  const n = Number(basename(at))
  if (join(dir, folder, String(n)) !== at || !(await readState(dir)))
    return failed([
      `${at} isn't the folder of a part. Run this in your own part, such as edit/parts/1 in the video's folder.`,
    ])
  return locked(dir, async () => {
    const state = await readState(dir)
    const part = state?.parts.find((p) => p.n === n)
    if (!part)
      return failed([
        `The video no longer has a part ${n}. Stop and tell the agent that gave you this work.`,
      ])
    const html = await page(at)
    if (!html) return failed(["index.html is missing or empty in your folder."])
    const own = await take(dir, state, part, html)
    if (own.problems.length) return failed(own.problems)
    const others = await earlier(dir, state, n)
    const { problems, copies } = await luggage(dir, own)
    problems.push(...clashes(others, own))
    if (problems.length) return failed(problems)
    await carry(copies)
    await directory(join(dir, folder, "done"))
    await atomic(finished(dir, n), html)
    part.done = hash(html)
    const joined = await publish(dir, state, inOrder([...others, own]))
    await atomic(stateFile(dir), state)
    const open = state.parts.filter((p) => !p.done)
    return {
      ok: true,
      problems: [],
      text: [
        joined
          ? `${part.label}: finished and joined into the video.`
          : `${part.label}: finished and saved. It isn't in index.html yet, because that file was changed since the last join. The lead agent runs \`parts join\` when all parts are back. You are done.`,
        open.length
          ? `Still being built: ${labels(open)}.`
          : "All parts are finished.",
      ].join(" "),
    }
  })
}

// ---- join ------------------------------------------------------------------

async function join_(dir, { replace } = {}) {
  dir = await fs.realpath(resolve(dir)).catch(() => resolve(dir))
  const no = (problem) => ({
    ok: false,
    missing: [],
    problems: [problem],
    text: problem,
  })
  if (!(await readState(dir)))
    return no(
      "This video isn't divided into parts. Run `parts split` in the video's folder first, or build the video yourself."
    )
  return locked(dir, async () => {
    const state = await readState(dir)
    const missing = state.parts.filter((p) => !p.done)
    const problems = []
    const taken = []
    for (const part of state.parts) {
      const at = join(dir, folder, String(part.n))
      const saved = part.done
        ? await fs.readFile(finished(dir, part.n), "utf8").catch(() => "")
        : ""
      const html = (await page(at)) || saved
      const now = await take(dir, state, part, html)
      if (!part.done) {
        // Its agent stopped early. Say how far it came.
        problems.push(
          `${part.label}: not finished. ${
            now.problems.length
              ? `In ${at}:\n${asks(now.problems)}`
              : `Its scenes are there. Look at them with \`review\` in ${at}, then run \`parts done\` there.`
          }`
        )
        continue
      }
      if (now.problems.length) {
        problems.push(
          `${part.label}: changed after it was finished. In ${at}:\n${asks(now.problems)}`
        )
        continue
      }
      now.html = html
      taken.push(now)
    }
    const copies = []
    if (!problems.length)
      for (const own of taken) {
        const found = await luggage(dir, own)
        copies.push(...found.copies)
        const all = [
          ...found.problems,
          ...clashes(
            taken.filter((t) => t.part.n < own.part.n),
            own
          ),
        ]
        if (all.length) problems.push(`${own.part.label}:\n${asks(all)}`)
      }
    if (problems.length)
      return {
        ok: false,
        missing: missing.map((p) => p.n),
        problems,
        text:
          (missing.length
            ? `${labels(missing)} ${missing.length === 1 ? "is" : "are"} still missing. Give ${missing.length === 1 ? "it" : "them"} to an agent again with the assignment from \`parts split\`, or finish the work in ${missing.length === 1 ? "its" : "their"} folder yourself.`
            : "The parts can’t be joined yet.") +
          "\n\n" +
          problems.join("\n\n"),
      }
    const html = await page(dir)
    if (html && hash(html) !== state.base && !replace)
      return no(
        "index.html was changed since the last join, so it wasn’t replaced. If those changes are your own fixes, the video is already joined: go on with index.html. To throw them away and join the parts again, run `parts join --replace`."
      )
    await carry(copies)
    for (const own of taken) {
      await atomic(finished(dir, own.part.n), own.html)
      own.part.done = hash(own.html)
    }
    await publish(dir, state, taken, replace)
    await atomic(stateFile(dir), state)
    return {
      ok: true,
      missing: [],
      problems: [],
      text: `All ${taken.length} parts are joined in index.html, ${state.duration}s long. Now review the whole video with \`review\`, look closely at the cuts between the parts (${list(state.parts.slice(1).map((p) => p.from + "s"))}) and make fixes in index.html itself. Each part has its own <style> and <script> there, and they only reach that part's clips, the ones with data-in-part. Give a clip you add to a part the same attribute. Don't run \`parts join\` again after that.`,
    }
  })
}

const usage = `parts split [--video FOLDER]
parts done [--video FOLDER]
parts join [--replace] [--video FOLDER]

Several agents can build one long video. Run "split" in the video's folder after the storyboard is approved: it makes a folder and an assignment for each agent. Each agent runs "done" in its own folder when its part is ready. Run "join" in the video's folder when all of them are back.`

async function command(args) {
  const [action, ...rest] = args
  if (!["split", "done", "join"].includes(action)) return usage
  let video = "."
  let replace = false
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--video" && rest[i + 1] !== undefined) video = rest[++i]
    else if (rest[i] === "--replace" && action === "join") replace = true
    else throw Error(`Unknown option ${rest[i]}.\n${usage}`)
  }
  const dir = resolve(video)
  if (!(await exists(dir))?.isDirectory())
    throw Error(`There is no folder ${dir}.`)
  if (action === "split") return (await split(dir)).text
  return (await (action === "done" ? done(dir) : join_(dir, { replace }))).text
}

module.exports = { split, done, join: join_, command, group }
if (require.main === module)
  command(process.argv.slice(2)).then(console.log, (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
