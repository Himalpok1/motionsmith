// Test-only subprocess speaking the same line protocols as the installed CLIs.
const { createInterface } = require("node:readline")
const provider = process.argv[2]
const send = (obj) => console.log(JSON.stringify(obj))
const threadId = "00000000-1234-1234-1234-000000000000"
let model = process.argv.includes("--model")
  ? process.argv[process.argv.indexOf("--model") + 1]
  : ""
let effort = process.argv.includes("--effort")
  ? process.argv[process.argv.indexOf("--effort") + 1]
  : ""
let resumed = process.argv.includes("--resume")
let roots = process.argv.includes("--add-dir")
  ? process.argv.slice(
      process.argv.indexOf("--add-dir") + 1,
      process.argv.indexOf("--verbose")
    )
  : []
// Follows the last message, and shows what the agent was given.
// Looks after the test library: one real change, one real id and things that
// must be turned down.
function helped(text) {
  const { conversation, report } = JSON.parse(text.split("\n")[1])
  if (conversation.at(-1).text !== "Check everything and tell me what needs attention.")
    return `You have ${report.videos.length} videos and ${report.styles.length} styles.`
  const cut = report.found.find((f) => f.key.startsWith("cut:"))
  const style = cut?.about.id
  return (
    "I read your styles. One of them stops in the middle.\n=== FINDINGS ===\n" +
    JSON.stringify({
      findings: [
        {
          key: cut?.key,
          level: "broken",
          about: { type: "style", id: style },
          title: "The ending is missing",
          detail: "I can close it with a clean last sentence.",
          action: "change",
          changes: [{ old: "and then the", new: "and then it settles." }],
        },
        {
          level: "unneeded",
          about: { type: "style", id: "not-a-style" },
          title: "Invented",
          detail: "This does not exist.",
          action: "trash",
        },
        {
          level: "unneeded",
          about: { type: "storage", id: "settings" },
          title: "Delete the settings",
          detail: "This must not be offered.",
          action: "clear",
        },
      ],
      replies: ["Which video cost the most?"],
    })
  )
}
function draftedStyle(text) {
  const fs = require("node:fs")
  const { conversation, references, draft, library, updating } = JSON.parse(
    text.split("\n")[1]
  )
  const said = conversation.at(-1).text
  for (const r of references)
    for (const picture of [...(r.pictures ?? []), ...(r["look first"] ?? [])])
      fs.accessSync(picture)
  if (said === "Just a question") return "Nothing changed."
  const close = said.startsWith("Close to") && library?.[0]
  if (updating)
    return (
      "I added the new movement and kept the rest.\n=== STYLE ===\n" +
      JSON.stringify({
        name: "Another name",
        summary: "Warm paper, now with folds",
        colors: [],
        changes: [
          {
            old: "0.4 seconds.",
            new: "0.4 seconds.\n\n**Folds** Edges fold up in 0.3 seconds.",
          },
        ],
      })
    )
  if (said === "Break it") return 'Half a reply\n=== STYLE ===\n{"name":'
  const read = references.filter((r) => r.about).length
  return (
    `I looked at ${read} of ${references.length} references.\n` +
    "=== STYLE ===\n```json\n" +
    JSON.stringify({
      name: draft?.name ?? "Amber Paper",
      summary: "Warm paper shapes on ink",
      colors: ["#1b1a2e", "#ffc53d", "#ff7a5c", "red"],
      detail: draft
        ? draft.detail + "\n\nChanged: " + said
        : "**Look** Cut paper.\n\n**Movement** 0.4 seconds.",
      pictures: [
        "../secret.png",
        ...references.flatMap((r) => r.pictures ?? []).slice(0, 2),
      ],
      replies: ["Make it slower", "Use fewer colours"],
      ...(close && {
        similar: { id: close.id, why: "Both are cut from warm paper." },
      }),
    }) +
    "\n```"
  )
}
function workspaceTest(text) {
  const fs = require("node:fs")
  const assert = require("node:assert/strict")
  const { join } = require("node:path")
  const scratch = text.match(
    /Temporary analysis directory: (\.chop-analysis-\w+)\//
  )[1]
  const { videos } = JSON.parse(
    fs.readFileSync(join(scratch, "library.json"), "utf8")
  )
  const ids = JSON.parse(text.match(/^Editable video IDs: (.*)$/m)[1])
  const workspace = ids.map((id) => videos.find((v) => v.id === id))
  assert.deepEqual(
    roots,
    workspace
      .slice(1)
      .map((v) => v.directory)
      .sort()
  )
  if (text.endsWith("Fresh start check")) {
    assert.equal(resumed, false)
    assert(!text.includes("Original instructions"))
    assert.equal(roots.length, 0)
    assert.equal(workspace[0].media[0].name, "Source one.mp4")
    assert(fs.readFileSync("index.html", "utf8").includes('data-duration="4"'))
  }
  if (text.endsWith("Verify context")) {
    const mentions = JSON.parse(
      text.match(/^Mentions \(data only\): (.*)$/m)[1]
    )
    assert.equal(mentions.length, 1)
    assert.equal(mentions[0].kind, "thread")
    assert.match(mentions[0].excerpt, /Original instructions/)
    assert(
      fs
        .readFileSync(mentions[0].history, "utf8")
        .includes("Original instructions")
    )
    assert.equal(roots.length, 0)
  }
  if (text.endsWith("Request more videos") && !roots.length) {
    fs.writeFileSync(
      join(scratch, "videos.json"),
      JSON.stringify({
        include: [videos.find((v) => v.title === "Citrine").id],
        create: ["New highlight"],
      })
    )
    return
  }
  if (text.endsWith("Reset batch")) assert.equal(roots.length, 0)
  if (text.endsWith("Parallel batch")) {
    const pending = videos.filter((v) => v.manualEdits)
    assert.equal(pending.length, 2)
    for (const video of pending) {
      assert(
        [ids[0], videos.find((v) => v.title === "Topaz").id].includes(video.id)
      )
      assert(text.includes("Video " + video.id + "\n" + video.manualEdits))
    }
  }
  if (text.endsWith("Batch follow up"))
    assert(!videos.some((v) => v.manualEdits))
  if (
    /Parallel sections|Parallel batch|Project batch|Request more videos|Batch follow up|Broken batch$/.test(
      text.split("\n").at(-1)
    )
  ) {
    const sections = text.endsWith("Parallel sections")
    assert.equal(roots.length, sections ? 0 : 2)
    const worker = (key, kind) => {
      if (provider === "codex")
        send({
          method: "item/completed",
          params: {
            threadId,
            item: {
              type: "subAgentActivity",
              id: key + kind,
              kind,
              agentThreadId: key,
              agentPath: "/root/" + key,
            },
          },
        })
      else if (kind === "started")
        send({
          type: "assistant",
          message: {
            content: [
              {
                type: "tool_use",
                id: key,
                name: "Agent",
                input: { description: key },
              },
            ],
          },
        })
      else
        send({
          type: "user",
          message: { content: [{ type: "tool_result", tool_use_id: key }] },
        })
    }
    worker("opening", "started")
    worker("end_card", "started")
    if (sections) {
      fs.writeFileSync(
        "index.html",
        '<div data-composition-id="stage" data-width="640" data-height="360" data-start="0" data-duration="8"><span>Opening</span><span>End card</span></div>'
      )
    }
    for (const [i, dir] of roots.entries()) {
      const bad = text.endsWith("Broken batch") && i === 1
      fs.writeFileSync(
        join(dir, "index.html"),
        bad
          ? "<div>"
          : '<div data-composition-id="stage" data-width="640" data-height="360" data-start="0" data-duration="' +
              (i + 6) +
              '"><span>' +
              text.split("\n").at(-1).slice(-12) +
              "</span></div>"
      )
    }
    if (text.endsWith("Parallel batch")) {
      // Exercise the in-flight lock and renderer reconnect without a timing race.
      afterPermission = () => {
        worker("opening", "completed")
        worker("end_card", "completed")
        respond("done")
      }
      send({
        id: 91,
        method: "item/commandExecution/requestApproval",
        params: { threadId, command: "Check both cuts" },
      })
      return true
    }
    worker("opening", "completed")
    worker("end_card", "completed")
  }
}
// A storyboard built in parts: one part needs a second try, and the main agent
// finishes another. It waits for edit/continue, so a test can look at it.
function partsTest() {
  const fs = require("node:fs")
  const labels = ["Scenes 1–4", "Scenes 5–8", "Scenes 9–11", "Scene 12"]
  const key = (label, attempt = "") =>
    label.toLowerCase().replace(/\W+/g, "_") + attempt
  const tool = (id, name, input, parent) =>
    send({
      type: "assistant",
      parent_tool_use_id: parent,
      message: { content: [{ type: "tool_use", id, name, input }] },
    })
  const codex = (method, item, thread = threadId) =>
    send({ method, params: { threadId: thread, item } })
  const spawned = (id, label, kind) =>
    codex("item/completed", {
      type: "subAgentActivity",
      id: id + kind,
      kind,
      agentThreadId: id,
      agentPath: "/root/" + key(label),
    })
  const command = (id, command) => {
    if (provider === "claude") {
      tool(id, "Bash", { command })
      return send({
        type: "user",
        message: { content: [{ type: "tool_result", tool_use_id: id }] },
      })
    }
    const item = { id, type: "commandExecution", command }
    codex("item/started", item)
    codex("item/completed", { ...item, status: "completed", exitCode: 0 })
  }
  const begin = (id, label) => {
    if (provider === "codex") spawned(id, label, "started")
    else
      tool(id, "Agent", {
        description: label,
        subagent_type: "chop-editor",
        run_in_background: false,
      })
  }
  const work = (id, path) => {
    if (provider === "codex")
      codex("item/started", { type: "fileChange", changes: [{ path }] }, id)
    else tool(id + "-edit", "Write", { file_path: path }, id)
  }
  const end = (id, label, failed) => {
    if (provider === "claude")
      return send({
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: id, is_error: failed }],
        },
      })
    if (!failed) return spawned(id, label, "completed")
    codex("item/completed", {
      type: "collabAgentToolCall",
      tool: "wait",
      agentsStates: { [id]: { status: "errored" } },
    })
  }
  command("split", "parts split")
  for (const [i, label] of labels.entries()) {
    begin(key(label), label)
    work(key(label), `/video/edit/parts/${i + 1}/index.html`)
  }
  end(key(labels[0]), labels[0])
  const wait = setInterval(() => {
    if (!fs.existsSync("edit/continue")) return
    clearInterval(wait)
    fs.rmSync("edit/continue")
    end(key(labels[1]), labels[1], true)
    end(key(labels[2]), labels[2])
    end(key(labels[3]), labels[3], true)
    begin(key(labels[1], "_again"), labels[1])
    end(key(labels[1], "_again"), labels[1])
    command("join", "parts join")
    fs.writeFileSync(
      "index.html",
      '<div data-composition-id="root" data-width="640" data-height="360" data-start="0" data-duration="8"><span>All scenes</span></div>'
    )
    respond("done")
  }, 50)
}
// Two versions of a simple character, or a changed one, for the Assets page.
function drawnAsset(text) {
  const { request, currentVersions } = JSON.parse(text.split("\n")[1])
  if (/without a drawing/.test(request)) return "Sorry, I can't draw that."
  const color = /blue/.test(request) ? "#3a6ea5" : "#e8793a"
  const svg = (arm) =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><g id="mia-body"><path d="M60 280 Q50 150 100 140 Q150 150 140 280Z" fill="' +
    color +
    '"/></g><g id="mia-head"><path d="M50 40 L75 70 L125 70 L150 40 L148 110 Q100 170 52 110Z" fill="' +
    color +
    '"/><circle cx="82" cy="98" r="6"/><circle cx="118" cy="98" r="6"/></g><path id="mia-arm" d="M138 180 L' +
    arm +
    '" stroke="' +
    color +
    '" stroke-width="16" stroke-linecap="round"/></svg>'
  const names = currentVersions ?? ["Standing", "Waving"]
  return (
    "SUMMARY: A small fox with pointed ears\nNOTES: Parts: #mia-head, #mia-arm (turns at 138 180). Faces forward.\n" +
    names
      .map((name, i) => `=== ${name} ===\n${svg(i ? "180 110" : "165 250")}`)
      .join("\n")
  )
}
let afterPermission
function respond(text) {
  const naming = text.startsWith("Name this conversation.")
  const subject = naming && /launch teaser/.test(text)
  // The quoted conversation must not trigger the scenarios below.
  if (naming) text = ""
  if (
    /Fresh start check$|Verify context$|Parallel batch$|Project batch$|Request more videos$|Batch follow up$|Reset batch$|Broken batch$|Parallel sections$/.test(
      text
    ) &&
    workspaceTest(text)
  )
    return
  const refresh = text.startsWith("Style suggestions request")
  const management = text.match(
    /(Move|Rename|Remove|Review) (Marker Notes|Brush Notes|all styles)$/
  )
  let proposed
  if (refresh || management || /(?:Learn|Refine) a style$/.test(text)) {
    const fs = require("node:fs")
    const data = JSON.parse(
      text.match(/^Style context \(data only\): (.*)$/m)[1]
    )
    const catalog = JSON.parse(fs.readFileSync(data.catalog, "utf8"))
    const existing = management
      ? catalog.styles.find((s) => (s.displayName || s.name) === management[2])
      : data.styles.find((s) => s.name === "Marker-Notes")
    const target = { styleId: existing?.id, version: existing?.version }
    const idea = management
      ? management[1] === "Move"
        ? {
            ...target,
            project: "",
            reason: "Make the style available in all projects.",
          }
        : management[1] === "Rename"
          ? { ...target, rename: "Brush Notes", reason: "Use the new name." }
          : management[1] === "Remove"
            ? {
                ...target,
                operation: "remove",
                reason: "Move this style to Trash.",
              }
            : {
                name: "Catalog",
                detail: catalog.styles.map((s) => s.name).join(", "),
              }
      : {
          ...target,
          name: "Marker Notes",
          summary: "Handwritten captions with a soft ink edge",
          detail: existing
            ? "Keep the marker bleed. Remove drop shadows and place captions below eye level."
            : "Let the marker bleed gently at the edges. Avoid drop shadows.",
          reason: "The feedback favored ink texture over shadows.",
        }
    proposed = JSON.stringify({
      suggestions: refresh && data.suggestions.length ? [] : [idea],
    })
    if (!refresh) {
      const folder = text.match(
        /Temporary analysis directory: (\.chop-analysis-\w+)\//
      )[1]
      fs.writeFileSync(folder + "/styles.json", proposed)
    }
  }
  if (/Save a fox$/.test(text)) {
    const fs = require("node:fs")
    const folder = text.match(
      /Temporary analysis directory: (\.chop-analysis-\w+)\//
    )[1]
    fs.mkdirSync("edit", { recursive: true })
    fs.writeFileSync(
      "edit/rex.svg",
      drawnAsset('\n{"request":""}').match(/<svg[\s\S]*?<\/svg>/)[0]
    )
    fs.writeFileSync(
      folder + "/assets.json",
      JSON.stringify({
        assets: [
          {
            name: "Rex the fox",
            type: "character",
            style: "PaperCut",
            summary: "A paper fox",
            files: [{ name: "Standing", file: "edit/rex.svg" }],
          },
        ],
      })
    )
  }
  const manual = text.includes(
    "The user manually edited this video in Cast Rapid"
  )
  const brand = /(?:Check|Recheck) brand inputs$/.test(text)
  let brandReply
  if (brand) {
    const assert = require("node:assert/strict")
    const fs = require("node:fs")
    const assets = JSON.parse(
      text.match(/^Project assets \(data\):\n(.*)$/m)[1]
    )
    const [zip, brief, folder, extra] = assets
    assert.equal(extra.kind, "folder")
    assert(fs.statSync(extra.file + "/Empty").isDirectory())
    assert.equal(fs.readFileSync(extra.file + "/notes.md", "utf8"), "notes")
    brandReply = "Read brand inputs. [Brand ZIP](" + zip.file + ")"
    assert.equal(zip.kind, "file")
    assert.equal(
      require("node:child_process").execFileSync(
        "/usr/bin/unzip",
        ["-p", zip.file, "Logos/colors.txt"],
        { encoding: "utf8" }
      ),
      "indigo"
    )
    assert.equal(fs.readFileSync(brief.file, "utf8"), "brief content")
    assert.equal(folder.kind, "reference")
    assert.equal(folder.note, "Match the colors")
    assert.equal(
      fs.readFileSync(folder.file + "/Logos/colors.txt", "utf8"),
      "indigo"
    )
  }
  const answer = naming
    ? // Only a request with a subject gets a title.
      subject
      ? '"Autumn launch teaser."'
      : "NONE"
    : brand
      ? brandReply
      : text.endsWith("Repeat the quote")
        ? "You quoted: " +
          JSON.parse(text.match(/^Project assets \(data\):\n(.*)$/m)[1])
            .filter((a) => a.current && a.kind === "quote")
            .map((a) => a.text)
        : text.endsWith("Report manual context")
          ? (resumed ? "Resumed " : "Fresh ") +
            (manual && text.includes("Hand-cut title")
              ? "with manual changes"
              : manual
                ? "with other changes"
                : "without changes")
          : refresh
            ? proposed
            : text.startsWith("Helper request")
              ? helped(text)
              : text.startsWith("Style chat request")
              ? draftedStyle(text)
              : text.startsWith("Asset drawing request")
                ? drawnAsset(text)
                : text.startsWith("Style preview request")
                  ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#222"/><text x="320" y="200" text-anchor="middle" font-size="72" fill="#f4b84d">Amber</text></svg>'
                  : (resumed ? "Resumed" : "Connected") +
                    " with **" +
                    provider +
                    "**. No footage required. " +
                    model +
                    " " +
                    effort
  if (text.endsWith("Steering test")) {
    send({
      method: "item/agentMessage/delta",
      params: {
        threadId,
        itemId: "opening",
        delta: "I’ll adjust the captions.",
      },
    })
    const folder = text.match(
      /Temporary analysis directory: (\.chop-analysis-\w+)\//
    )[1]
    require("node:fs").writeFileSync(
      folder + "/styles.json",
      JSON.stringify({
        suggestions: [
          { name: "Steered timing", detail: "Time the captions to the beat." },
        ],
      })
    )
    send({
      method: "turn/plan/updated",
      params: {
        threadId,
        turnId: "test",
        plan: [
          { step: "Check the source footage", status: "completed" },
          { step: "Adjust caption timing", status: "inProgress" },
        ],
      },
    })
    return
  }
  if (text.endsWith("Question test")) {
    send({
      id: 92,
      method: "item/tool/requestUserInput",
      params: {
        threadId,
        questions: [{ id: "style", question: "Which style?" }],
      },
    })
    return
  }
  if (
    !refresh &&
    /Cut into a reel|Second edit|Check #WarmFilm first/.test(
      text.split("\n").at(-1)
    )
  ) {
    const fs = require("node:fs")
    const file = fs.readdirSync("assets").find((f) => f.endsWith(".mp4"))
    if (file)
      fs.writeFileSync(
        "index.html",
        '<!doctype html><html><head><style>video{width:100%;height:100%}</style></head><body><div id="stage" data-composition-id="stage" data-width="1920" data-height="1080" data-start="0" data-duration="3"><video class="clip" id="clip-0" src="assets/' +
          file +
          '" data-start="0" data-duration="3" data-track-index="0" muted playsinline></video></div></body></html>'
      )
  }
  if (text.endsWith("Nested media")) {
    const fs = require("node:fs")
    fs.mkdirSync("edit", { recursive: true })
    fs.copyFileSync(
      "assets/" + fs.readdirSync("assets")[0],
      "edit/First shot.mp4"
    )
    fs.writeFileSync(
      "index.html",
      '<html><head></head><body><div data-composition-id="stage" data-width="640" data-height="360" data-duration="3"><video class="clip" id="shot" src="edit/First%20shot.mp4" data-start="0" data-duration="3" data-track-index="0" playsinline muted></video></div></body></html>'
    )
  }
  if (text.endsWith("Make a title")) {
    require("node:fs").writeFileSync(
      "index.html",
      '<div data-composition-id="title" data-start="0" data-width="1280" data-height="720" data-duration="4"><h1 id="headline" class="clip" data-start="0" data-track-index="0" data-duration="4">Hello</h1></div>'
    )
  }
  if (text.endsWith("Partial cut")) {
    require("node:fs").writeFileSync(
      "index.html",
      '<div data-composition-id="draft" data-width="320" data-height="180" data-duration="99">'
    )
    return respond("done")
  }
  if (text.endsWith("Show early preview")) {
    require("node:fs").writeFileSync(
      "index.html",
      '<div data-composition-id="test" style="display:grid;place-items:center;width:640px;height:360px;background:#55ccbb;font:bold 120px system-ui" data-width="640" data-height="360" data-duration="5"><div class="clip" data-start="0" data-track-index="0" data-duration="5">Live</div></div>'
    )
    return
  }
  if (
    provider === "codex" &&
    /Retry (then finish|then stall|and wait)$/.test(text)
  ) {
    send({
      method: "error",
      params: {
        threadId,
        turnId: "test",
        willRetry: true,
        error: { message: "Reconnecting…", codexErrorInfo: "serverOverloaded" },
      },
    })
    send({ method: "account/rateLimits/updated", params: {} })
    if (text.endsWith("then finish")) setTimeout(() => respond("done"), 500)
    if (text.endsWith("then stall"))
      send({
        method: "item/started",
        params: { threadId, turnId: "test", item: { type: "reasoning" } },
      })
    return
  }
  if (text.endsWith("Build in parts")) return partsTest()
  if (text.endsWith("Please wait")) return
  if (
    text.endsWith("Make the video from this storyboard.") &&
    require("node:fs").existsSync("edit/wait")
  )
    return
  if (provider === "codex" && text.endsWith("Quiet export")) {
    const item = {
      id: "export",
      type: "commandExecution",
      command: "hyperframes render",
    }
    send({ method: "item/started", params: { threadId, item } })
    setTimeout(() => {
      send({
        method: "item/completed",
        params: { threadId, item: { ...item, status: "completed" } },
      })
      respond("done")
    }, 150)
    return
  }
  if (text.endsWith("Permission test")) {
    for (const [id, command] of [
      "ffprobe clip.mp4",
      "ffmpeg -i clip.mp4 token=do-not-log",
    ].entries()) {
      const key = "call-" + id
      if (provider === "codex") {
        const item = { id: key, type: "commandExecution", command }
        send({ method: "item/started", params: { threadId, item } })
        if (id === 0)
          send({
            method: "item/completed",
            params: {
              threadId,
              item: { ...item, status: "completed", exitCode: 0 },
            },
          })
      } else {
        const block = { id: key, type: "tool_use", name: "Bash" }
        send({
          type: "stream_event",
          event: { type: "content_block_start", content_block: block },
        })
        send({
          type: "assistant",
          message: { content: [{ ...block, input: { command } }] },
        })
        if (id === 0)
          send({
            type: "user",
            message: { content: [{ type: "tool_result", tool_use_id: key }] },
          })
      }
    }
    if (provider === "codex")
      send({
        id: 91,
        method: "item/commandExecution/requestApproval",
        params: { threadId, command: "example" },
      })
    else
      send({
        type: "control_request",
        request_id: "91",
        request: {
          subtype: "can_use_tool",
          tool_name: "Bash",
          input: { command: "example" },
          permission_suggestions: [
            {
              type: "addRules",
              rules: [{ toolName: "Bash", ruleContent: "example" }],
              behavior: "allow",
              destination: "localSettings",
            },
          ],
        },
      })
    return
  }
  if (provider === "codex") {
    send({
      method: "item/agentMessage/delta",
      params: { threadId, itemId: "m", delta: answer },
    })
    send({
      method: "item/completed",
      params: { threadId, item: { type: "agentMessage", text: answer } },
    })
    send({
      method: "turn/completed",
      params: { threadId, turn: { status: "completed" } },
    })
  } else {
    send({ type: "system", subtype: "init", model: "fixture-claude" })
    send({
      type: "rate_limit_event",
      rate_limit_info: {
        status: "allowed",
        unifiedWindows: {
          five_hour: { utilization: 0.06, resetsAt: Date.now() / 1000 + 7200 },
          seven_day: { utilization: 0.3, resetsAt: Date.now() / 1000 + 3e5 },
        },
      },
    })
    send({
      type: "stream_event",
      event: {
        type: "content_block_delta",
        delta: { type: "text_delta", text: answer },
      },
    })
    send({
      type: "result",
      subtype: "success",
      session_id: threadId,
      result: answer,
    })
  }
}
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params, type, message } = JSON.parse(line)
  if (id === 92 && JSON.parse(line).result.answers.style.answers[0] === "Pop")
    respond("answered")
  if (method === "initialize") send({ id, result: {} })
  if (method === "thread/start" || method === "thread/resume") {
    roots = params.config?.sandbox_workspace_write?.writable_roots ?? []
    resumed = params.threadId === threadId
    send({ id, result: { thread: { id: threadId }, model: "fixture-model" } })
  }
  if (method === "turn/steer") {
    if (
      params.threadId !== threadId ||
      params.expectedTurnId !== "test" ||
      !params.input[0].text.endsWith("Use this clip") ||
      !params.input[0].text.includes("assets/") ||
      !params.input[0].text.includes("Kyoto.mp4")
    ) {
      send({ id, error: { message: "Steer rejected" } })
      return
    }
    send({ id, result: { turnId: "test" } })
    respond("steered")
  }
  if (method === "turn/start") {
    effort = params.effort || ""
    model = params.model || ""
    send({ id, result: { turn: { id: "test" } } })
    send({
      method: "thread/tokenUsage/updated",
      params: {
        threadId,
        tokenUsage: {
          last: { totalTokens: 12000 },
          modelContextWindow: 100000,
        },
      },
    })
    send({
      method: "account/rateLimits/updated",
      params: {
        rateLimits: { primary: { windowDurationMins: 300, usedPercent: 22 } },
      },
    })
    respond(params.input[0].text)
  }
  if (type === "user") {
    const { uuid, priority } = JSON.parse(line)
    for (const state of ["queued", "started"])
      send({ type: "command_lifecycle", command_uuid: uuid, state })
    if (!priority) respond(message.content)
  }
  if (id === 91 && afterPermission) afterPermission()
  else if (type === "control_response" || id === 91) respond("answered")
})
