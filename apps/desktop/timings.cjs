// How long each part of making a video takes, in a small file on this Mac. It
// holds times and counts only: no words, names or addresses, and it is never
// sent anywhere.
const fs = require("node:fs/promises")
const { app } = require("electron")
const { join } = require("node:path")

const most = 1000
let writing = Promise.resolve()
function note(kind, values) {
  writing = writing
    .then(async () => {
      const file = join(app.getPath("userData"), "timings.jsonl")
      const line = JSON.stringify({ at: Date.now(), kind, ...values })
      const old = await fs.readFile(file, "utf8").catch(() => "")
      const lines = old.split("\n").filter(Boolean)
      if (lines.length < most) return fs.appendFile(file, line + "\n")
      await fs.writeFile(
        file,
        [...lines.slice(-most / 2), line].join("\n") + "\n"
      )
    })
    .catch(() => {})
  return writing
}
module.exports = { note }
