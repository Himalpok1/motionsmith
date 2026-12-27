// Which agents exist and what a model name may look like. "api" models are
// "<connection>/<model>", because a server can name its models freely.
const { modelRef } = require("./connections.cjs")
const agentNames = ["codex", "claude", "api"]
function validModel(provider, model) {
  if (typeof model !== "string") return false
  if (!model) return true
  return provider === "api"
    ? modelRef.test(model)
    : /^[a-z0-9][a-z0-9._:/-]{0,119}$/i.test(model)
}
module.exports = { agentNames, validModel }
