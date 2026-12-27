const { releases: channel, asset } = require("./brand.cjs")
const releases = channel && "https://github.com/" + channel

function manifest(version, sha256, size) {
  if (!releases) throw Error("Set a release page in brand.cjs first.")
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Expected a stable version")
  return {
    currentRelease: version,
    releases: [
      {
        version,
        updateTo: {
          version,
          name: "Motionsmith " + version,
          pub_date: new Date().toISOString(),
          notes: "See GitHub Releases for changes.",
          url: releases + "/download/v" + version + "/" + asset,
          sha256,
          size,
        },
      },
    ],
  }
}

// Squirrel verifies the update against this app’s signature and applies it on
// normal quit. Never force a restart while a render or agent could be running.
function updates({ autoUpdater, dialog, shell }, enabled) {
  if (!releases) return { type: "separator" }
  const label = "Check for Updates…"
  if (!enabled)
    return {
      label: "View Releases…",
      click: () => shell.openExternal(releases),
    }
  let status = "idle"
  let requested = false
  function finish(next) {
    status = next
    if (requested) {
      const message = {
        ready: "Motionsmith will update the next time you quit.",
        current: "Motionsmith is up to date.",
        error: "Couldn’t check for updates. Try again later.",
      }[next]
      void dialog.showMessageBox({ message, buttons: ["OK"] })
    }
    requested = false
  }
  function check(manual) {
    requested ||= manual
    if (status === "checking") return
    if (status === "ready") return finish("ready")
    status = "checking"
    try {
      autoUpdater.checkForUpdates()
    } catch {
      finish("error")
    }
  }
  autoUpdater.on("error", () => finish("error"))
  autoUpdater.on("update-not-available", () => finish("current"))
  autoUpdater.on("update-downloaded", () => finish("ready"))
  autoUpdater.setFeedURL({
    url: releases + "/latest/download/releases.json",
    serverType: "json",
  })
  check(false)
  return { label, click: () => check(true) }
}
// If somebody opens the app on the image, let them finish the install
// before creating a window. Electron restarts the new copy on success.
function offerInstall({ app, dialog }) {
  const choice = dialog.showMessageBoxSync({
    type: "question",
    message: "Move Motionsmith to Applications?",
    detail:
      "Motionsmith will reopen from Applications so you can eject the disk image.",
    buttons: ["Move to Applications", "Continue Here"],
    defaultId: 0,
    cancelId: 1,
  })
  if (choice !== 0) return false
  let conflict = false
  try {
    if (
      app.moveToApplicationsFolder({
        conflictHandler: () => {
          conflict = true
          return false
        },
      })
    )
      return true
    if (!conflict) return false
  } catch {
    // Finder can handle permissions and replacements explicitly.
  }
  dialog.showMessageBoxSync({
    type: "info",
    message: conflict
      ? "Motionsmith is already in Applications"
      : "Motionsmith couldn’t move to Applications",
    detail:
      "To finish installing, quit Motionsmith and drag it to Applications in Finder.",
    buttons: ["Continue Here"],
  })
  return false
}
module.exports = { manifest, asset, updates, offerInstall }
