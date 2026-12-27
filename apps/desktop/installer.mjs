import { execFileSync } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Resvg } from "@resvg/resvg-js"
import sharp from "sharp"

const width = 640
const height = 416
const left = 192
const right = width - left
const y = 192

// Finder supplies both icons and their labels in dark text, so the paper
// stays light. The keyframe curve from the app icon points the way across.
export async function installerArt(dir) {
  const diamond = (x, cy, r) =>
    `M${x} ${cy - r}L${x + r} ${cy}L${x} ${cy + r}L${x - r} ${cy}Z`
  const from = left + 76
  const to = right - 76
  const middle = width / 2
  const peak = y - 34
  const base = y + 14
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="#e9ebf0"/>
    <rect width="${width}" height="96" fill="#16181d"/>
    <path d="M${from} ${base}C${from + 26} ${base} ${middle - 26} ${peak} ${middle} ${peak}S${to - 26} ${base} ${to} ${base}" fill="none" stroke="#16181d" stroke-width="5"/>
    <path d="${diamond(from, base, 10)}" fill="#ff5a36"/>
    <path d="${diamond(middle, peak, 15)}" fill="#ffc53d"/>
    <path d="${diamond(to, base, 10)}" fill="#2558ea"/>
    <g font-family="Helvetica Neue" text-anchor="middle" fill="#fff">
      <text x="${middle}" y="46" font-size="26" font-weight="700" letter-spacing="-.8">Install Motionsmith</text>
      <text x="${middle}" y="71" font-size="14" font-weight="500">Drag Motionsmith to Applications, then open it from there.</text>
    </g>
  </svg>`
  const png = new Resvg(svg).render().asPng()
  await writeFile(join(dir, "Install@2x.png"), png)
  const background = join(dir, "Install.png")
  await sharp(png).resize(width, height).toFile(background)
  return background
}

export async function buildInstaller(app, dir, dmg) {
  const spec = {
    title: "Motionsmith",
    icon: join(dir, "Motionsmith.icns"),
    background: await installerArt(dir),
    "icon-size": 108,
    window: { position: { x: 240, y: 160 }, size: { width, height } },
    contents: [
      { x: left, y, path: app },
      { x: right, y, type: "link", path: "/Applications" },
    ],
  }
  const settings = join(dir, "installer.json")
  await writeFile(settings, JSON.stringify(spec))
  // Write Finder metadata directly. No Apple Events or visible Finder windows.
  execFileSync(
    "uvx",
    [
      "--from",
      "dmgbuild==1.6.7",
      "dmgbuild",
      "-s",
      settings,
      "Motionsmith",
      dmg,
    ],
    { stdio: "inherit" }
  )
}
