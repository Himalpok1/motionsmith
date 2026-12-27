import test from "node:test"
import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const unpublished = require("./updates.cjs")
delete require.cache[require.resolve("./updates.cjs")]
require("./brand.cjs").releases = "example/app/releases"
const { manifest, updates, offerInstall } = require("./updates.cjs")

test("no server is contacted until a release page is set", () => {
  const desktop = {
    autoUpdater: { setFeedURL: () => assert.fail("Contacted a server") },
  }
  assert.deepEqual(unpublished.updates(desktop, true), { type: "separator" })
  assert.throws(() => unpublished.manifest("0.1.0", "", 0), /release page/)
})

test("the Mac feed pins the version, size and hash to one signed archive", () => {
  const feed = manifest("0.1.0", "a".repeat(64), 100)
  assert.equal(feed.currentRelease, "0.1.0")
  const [release] = feed.releases
  assert.equal(release.version, feed.currentRelease)
  assert.equal(release.updateTo.version, release.version)
  assert.equal(
    release.updateTo.url,
    "https://github.com/example/app/releases/download/v0.1.0/Motionsmith-mac-arm64.zip"
  )
  assert.equal(release.updateTo.size, 100)
  assert.equal(release.updateTo.sha256, "a".repeat(64))
  assert.throws(() => manifest("nightly", "", 0))
})

test("updates coalesce requests, recover offline and wait for normal quit", () => {
  const autoUpdater = new EventEmitter()
  let calls = 0
  const notices = []
  autoUpdater.checkForUpdates = () => {
    calls++
  }
  autoUpdater.setFeedURL = (feed) => {
    assert.deepEqual(feed, {
      serverType: "json",
      url: "https://github.com/example/app/releases/latest/download/releases.json",
    })
  }
  const desktop = {
    autoUpdater,
    dialog: { showMessageBox: ({ message }) => notices.push(message) },
  }
  assert.equal(updates(desktop, false).label, "View Releases…")
  assert.equal(calls, 0)
  const menu = updates(desktop, true)
  assert.equal(calls, 1)
  autoUpdater.emit("error", Error("offline"))
  assert.equal(notices.length, 0)
  menu.click()
  menu.click()
  assert.equal(calls, 2)
  autoUpdater.emit("update-not-available")
  assert.match(notices.pop(), /up to date/)
  menu.click()
  autoUpdater.emit("update-downloaded")
  assert.match(notices.pop(), /quit/)
  menu.click()
  assert.equal(calls, 3)
})

test("opening the installer copy offers a move without replacing an existing app", () => {
  const prompts = []
  let choice = 1
  const dialog = {
    showMessageBoxSync: (options) => {
      prompts.push(options.message)
      return choice
    },
  }
  const app = {
    moveToApplicationsFolder: () => {
      throw Error("unauthorized move")
    },
  }
  assert.equal(offerInstall({ app, dialog }), false)
  assert.equal(prompts.length, 1)
  choice = 0
  app.moveToApplicationsFolder = () => true
  assert.equal(offerInstall({ app, dialog }), true)
  app.moveToApplicationsFolder = ({ conflictHandler }) =>
    conflictHandler("exists")
  assert.equal(offerInstall({ app, dialog }), false)
  assert.match(prompts.at(-1), /already in Applications/)
  app.moveToApplicationsFolder = () => {
    throw Error("read only")
  }
  assert.equal(offerInstall({ app, dialog }), false)
  assert.match(prompts.at(-1), /couldn’t move/)
})
