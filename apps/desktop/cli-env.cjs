// The environment for the Codex and Claude Code CLIs. Claude Code prefers an
// API key over a signed-in plan whenever it finds one, which would quietly bill
// the key instead. Someone who wants to use a key adds an API connection.
const { homedir } = require("node:os")
const { join } = require("node:path")

function cliEnvironment(home = homedir(), source = process.env) {
  const env = {
    ...source,
    // kit/bin has a launcher for the bundled HyperFrames.
    MOTIONSMITH_NODE: process.execPath,
    PATH: [
      join(__dirname, "kit/bin"),
      source.PATH,
      join(home, ".local/bin"),
      join(home, ".bun/bin"),
      "/opt/homebrew/bin",
      "/usr/local/bin",
    ].join(":"),
  }
  for (const name of [
    "ELECTRON_RUN_AS_NODE",
    "CLAUDECODE",
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
  ])
    delete env[name]
  return env
}
module.exports = { cliEnvironment }
