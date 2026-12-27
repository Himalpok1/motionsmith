// Downloads the files of a model that runs on this Mac, and checks that they
// are the ones the app was made for.
const { createReadStream, createWriteStream, promises: fs } = require("node:fs")
const { createHash } = require("node:crypto")
const { join } = require("node:path")
const { Readable, Transform } = require("node:stream")
const { pipeline } = require("node:stream/promises")

async function complete(dir, files) {
  const sizes = await Promise.all(
    files.map((file) =>
      fs.stat(join(dir, file.name)).then(
        (s) => s.size === file.size,
        () => false
      )
    )
  )
  return sizes.every(Boolean)
}
async function hash(file) {
  const sum = createHash("sha256")
  for await (const chunk of createReadStream(file)) sum.update(chunk)
  return sum.digest("hex")
}
async function download({ dir, from, files, signal, progress }) {
  await fs.mkdir(dir, { recursive: true })
  const total = files.reduce((n, f) => n + f.size, 0)
  let done = 0
  for (const file of files) {
    const path = join(dir, file.name)
    const had = await fs.stat(path).catch(() => null)
    if (had?.size === file.size && (await hash(path)) === file.sha256) {
      progress?.((done += file.size), total)
      continue
    }
    const part = path + ".part"
    const before = done
    try {
      const response = await fetch(from + file.name, { signal })
      if (!response.ok || !response.body)
        throw Error("The model could not be downloaded. Try again later.")
      const sum = createHash("sha256")
      await pipeline(
        Readable.fromWeb(response.body),
        new Transform({
          transform(chunk, _, next) {
            done += chunk.length
            sum.update(chunk)
            progress?.(done, total)
            // Never fill the disk with something that isn't the file.
            next(
              done - before > file.size
                ? Error("The download was not the file it should be.")
                : null,
              chunk
            )
          },
        }),
        createWriteStream(part),
        { signal }
      )
      if (sum.digest("hex") !== file.sha256)
        throw Error("The download was damaged. Try again.")
      await fs.rename(part, path)
    } finally {
      await fs.rm(part, { force: true })
    }
  }
}
module.exports = { complete, download }
