// Knows when an export would come out the same as the last one.
const fs = require("node:fs/promises")
const { join, dirname } = require("node:path")
const { randomUUID } = require("node:crypto")
const { hash } = require("./history.cjs")

// What else can change the picture: scripts, styles and data files. Any new time
// or size counts as a change. That can cost a render that wasn't needed, but it
// never passes off an old video as the new one.
const quality = "standard"
async function contents(dir, version) {
  // Conversations and snapshots are kept beside the cut and are never in it.
  const skip = /^(?:Versions|Threads|edit\/frames|conversation\.jsonl|video\.json)$/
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
  return hash(
    JSON.stringify([
      version,
      require("hyperframes/package.json").version,
      quality,
      list,
    ])
  )
}
// The last export again, when nothing in the video or that file has changed.
async function reuse(last, key, made, destination) {
  if (!last?.made || last.key !== key || last.made !== made) return false
  const info = await fs.lstat(last.path).catch(() => null)
  if (!info?.isFile() || info.mtimeMs !== last.modified) return false
  if (last.path === destination) return true
  const tmp = join(dirname(destination), ".chop-" + randomUUID() + ".mp4")
  try {
    await fs.copyFile(last.path, tmp, fs.constants.COPYFILE_FICLONE)
    await fs.rename(tmp, destination)
  } finally {
    await fs.rm(tmp, { force: true })
  }
  return true
}
module.exports = { contents, reuse, quality }
