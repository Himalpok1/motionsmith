// Renders the preview of every look from its own example, so the picture in the
// app is always what the example really does. Run it after changing a look.
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"

const kit = join(import.meta.dirname, "kit")
const cli = join(
  import.meta.dirname,
  "node_modules/hyperframes/bin/hyperframes.mjs"
)
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" }
if (existsSync(chrome)) env.HYPERFRAMES_BROWSER_PATH ??= chrome
const only = process.argv.slice(2)
for (const name of readdirSync(join(kit, "looks"))) {
  if (only.length && !only.includes(name)) continue
  const look = join(kit, "looks", name)
  const dir = mkdtempSync(join(tmpdir(), "look-"))
  try {
    cpSync(join(look, "example.html"), join(dir, "index.html"))
    cpSync(join(kit, "lib"), join(dir, "edit/lib"), { recursive: true })
    const video = join(dir, "out.mp4")
    execFileSync(process.execPath, [cli, "render", dir, "-o", video], {
      env,
      stdio: "ignore",
      timeout: 180000,
    })
    const ffmpeg = (...args) =>
      execFileSync("ffmpeg", ["-v", "error", "-y", ...args])
    ffmpeg(
      "-i",
      video,
      "-an",
      "-vf",
      "scale=640:-2",
      "-c:v",
      "libx264",
      "-crf",
      "27",
      "-preset",
      "slow",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      join(look, "preview.mp4")
    )
    ffmpeg("-ss", "2.4", "-i", video, "-frames:v", "1", join(dir, "still.png"))
    await sharp(join(dir, "still.png"))
      .resize(640)
      .webp({ quality: 82 })
      .toFile(join(look, "preview.webp"))
    console.log("Rendered " + name)
  } catch (error) {
    console.error("Failed " + name + ": " + error.message.slice(0, 300))
    process.exitCode = 1
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
