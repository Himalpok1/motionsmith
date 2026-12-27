import assert from "node:assert/strict"
import { promises as fs } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

const require = createRequire(import.meta.url)
const { command } = require("./review.cjs")

async function folder(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), "motionsmith-quick-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return dir
}

test("review checks a video and takes both sets of frames side by side", async (t) => {
  const dir = await folder(t)
  const calls = []
  let open = 0,
    most = 0
  const run = async (args) => {
    calls.push(args)
    most = Math.max(most, ++open)
    await new Promise((done) => setTimeout(done, 20))
    open--
    if (args[0] === "check")
      return {
        stdout:
          "Working\n" +
          JSON.stringify(
            {
              lint: {
                findings: [
                  { severity: "error", code: "bad", message: "Broken" },
                  { severity: "info", code: "quiet", message: "No sound" },
                ],
              },
            },
            null,
            2
          ),
        stderr: "",
      }
    const out = args.at(-1)
    return {
      stdout: JSON.stringify({ contactSheets: [out + "/sheet.jpg"] }, null, 2),
      stderr: "",
    }
  }
  const text = await command([dir, "--at", "0,1.5"], run)
  assert.equal(most, 3)
  assert.match(text, /1 error\(s\) to fix/)
  assert.doesNotMatch(text, /No sound/)
  assert.match(text, /edit\/frames\/all\/sheet\.jpg/)
  assert.match(text, /edit\/frames\/close\/sheet\.jpg/)
  assert.equal((await command([dir], run)).includes("close"), false)
  await assert.rejects(command([dir, "--at", "soon"], run), /seconds/)

  const { summarizeCheck } = require("./review.cjs")
  const stopped = { ok: false, error: { message: "No index.html" } }
  assert.equal(
    summarizeCheck(stopped),
    "The check could not run. No index.html"
  )

  // One part failing doesn't hide the other.
  const half = await command([dir], async (args) =>
    args[0] === "check" ? run(args) : { stdout: "", stderr: "No browser" }
  )
  assert.match(half, /Broken/)
  assert.match(half, /could not be rendered\. No browser/)
})

test("a table in a reply is shown as a table", async () => {
  const { createElement } = await import("react")
  const { renderToStaticMarkup } = await import("react-dom/server")
  const { default: Markdown } = await import("react-markdown")
  const { remarkTables } = await import("./src/tables.ts")
  const html = (text) =>
    renderToStaticMarkup(
      createElement(
        Markdown,
        { skipHtml: true, remarkPlugins: [remarkTables] },
        text
      )
    ).replaceAll("\n", "")

  assert.equal(
    html(
      "The cut:\n| Time | **Look** |\n|---|--:|\n| 0–2 s | *Paper* `a\\|b` |\n| 2 \\| 3 | one<br>two |\n\nDone."
    ),
    "<p>The cut:</p><table><thead><tr><th>Time</th>" +
      '<th style="text-align:right"><strong>Look</strong></th></tr></thead>' +
      '<tbody><tr><td>0–2 s</td><td style="text-align:right">' +
      "<em>Paper</em> <code>a|b</code></td></tr>" +
      '<tr><td>2 | 3</td><td style="text-align:right">one<br/>two</td></tr>' +
      "</tbody></table><p>Done.</p>"
  )
  // The outer lines are optional, a short row is filled, and a table may sit
  // in a list or be followed at once by more text.
  assert.equal(
    html("- a | b\n  --- | ---\n  1 |\n  after").match(/<td>/g).length,
    2
  )
  assert.match(html("a | b\n--- | ---\n1 | 2\nafter"), /<\/table><p>after<\/p>/)
  // Ordinary text with a | in it stays as it was.
  for (const text of [
    "a | b",
    "a | b\nc | d",
    "a | b\n--- | --- | ---",
    "```\n|a|\n|-|\n```",
  ])
    assert.doesNotMatch(html(text), /<table/)
  assert.match(html("**a** | b\nc"), /<p><strong>a<\/strong> \| bc<\/p>/)
})
