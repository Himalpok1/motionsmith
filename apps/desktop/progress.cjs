// What is happening to a video, told to every window and to paired phones.
const { BrowserWindow } = require("electron")
const listeners = new Set()
function progress(id, state) {
  for (const w of BrowserWindow.getAllWindows())
    if (!w.isDestroyed()) w.webContents.send("chop:progress", id, state)
  for (const listener of listeners) listener(id, state)
}
// Something was saved from the window itself, which already knows about it.
function changed(id, part = "library") {
  for (const listener of listeners) listener(id, undefined, part)
}
const listen = (listener) => listeners.add(listener)
module.exports = { progress, changed, listen }
