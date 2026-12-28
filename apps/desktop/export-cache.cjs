// Keeps finished videos by what is in them, so one render can go to the Mac,
// to a phone and to a second file without being made again.
const fs = require("node:fs/promises")
const { join, dirname } = require("node:path")
const { randomUUID } = require("node:crypto")
const { hash } = require("./history.cjs")
const { inputs, revisionOf } = require("./inputs.cjs")

const quality = "standard"
// Every file beside the cut, by size and time. Only for cuts with a script that
// can load something nobody can name in advance. It can cost a render that
// wasn't needed, but never passes off an old video as the new one.
async function everything(dir) {
  // Conversations and snapshots are kept beside the cut and are never in it.
  const skip = /^(?:Versions|Threads|edit\/frames|edit\/parts|conversation\.jsonl|video\.json)$/
  const list = []
  async function visit(folder) {
    for (const name of (await fs.readdir(join(dir, folder))).sort()) {
      const path = folder ? folder + "/" + name : name
      if (name.startsWith(".") || skip.test(path)) continue
      const info = await fs.lstat(join(dir, path))
      if (info.isDirectory()) await visit(path)
      else list.push([path, info.size, info.mtimeMs])
    }
  }
  await visit("")
  return list
}
// `version` is the cut. `key` is that cut made by this renderer.
async function identify(dir, app) {
  const html = await fs.readFile(join(dir, "index.html"), "utf8")
  const found = await inputs(dir, html)
  const version = await revisionOf(dir, html, found)
  const key = hash(
    JSON.stringify([
      version,
      app,
      require("hyperframes/package.json").version,
      quality,
      ...(found.unsure ? [await everything(dir)] : []),
    ])
  )
  return { version, key, missing: found.missing }
}

const day = 86400000
const renders = (folder) => {
  const path = (key) => {
    if (!/^[a-f0-9]{64}$/.test(key)) throw Error("Unknown video")
    return join(folder, key + ".mp4")
  }
  return {
    path,
    async find(key) {
      const file = path(key)
      if (!(await fs.lstat(file).catch(() => null))?.isFile()) return null
      const now = new Date()
      await fs.utimes(file, now, now).catch(() => {})
      return file
    },
    // Takes over a checked file. Its name says what is in it, so it is final.
    async keep(key, file) {
      await fs.rename(file, path(key))
      return path(key)
    },
    async temporary() {
      await fs.mkdir(folder, { recursive: true, mode: 0o700 })
      return join(folder, "." + randomUUID() + ".mp4")
    },
    // Copies of recent videos cost little, because the disk shares them.
    async sweep(most = 20) {
      const files = []
      for (const name of await fs.readdir(folder).catch(() => [])) {
        const file = join(folder, name)
        const info = await fs.lstat(file).catch(() => null)
        if (info?.isFile()) files.push({ file, name, time: info.mtimeMs })
      }
      files.sort((a, b) => b.time - a.time)
      for (const [n, { file, name, time }] of files.entries())
        if (name.startsWith(".") ? Date.now() - time > day : n >= most || Date.now() - time > 14 * day)
          await fs.rm(file, { force: true })
    },
  }
}
// The old file stays until the new one is complete beside it.
async function publish(file, destination) {
  const tmp = join(dirname(destination), ".chop-" + randomUUID() + ".mp4")
  try {
    await fs.copyFile(file, tmp, fs.constants.COPYFILE_FICLONE)
    await fs.rename(tmp, destination)
  } finally {
    await fs.rm(tmp, { force: true })
  }
}
module.exports = { identify, renders, publish, quality }
