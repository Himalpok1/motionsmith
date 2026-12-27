import { createHash } from "node:crypto"
import { packageMedia } from "./media-package.mjs"
import { buildInstaller } from "./installer.mjs"
import { packager } from "@electron/packager"
import { Resvg } from "@resvg/resvg-js"
import { execFileSync, spawnSync } from "node:child_process"
import {
  cp,
  readFile,
  writeFile,
  mkdtemp,
  mkdir,
  rm,
  readdir,
  readlink,
  rename,
} from "node:fs/promises"
import { join, resolve } from "node:path"
import { release, tmpdir } from "node:os"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const root = import.meta.dirname
const { manifest, asset } = require("./updates.cjs")
const signedRelease = process.argv.includes("--release")
// Replaces the copy in Applications and leaves no other one behind.
const install = process.argv.includes("--install")
const installed = "/Applications/Cast Rapid.app"
// The app had another name before. That copy goes when this one is in place.
const former = "/Applications/Motionsmith.app"
const running = () =>
  [installed, former].some(
    (path) => spawnSync("pgrep", ["-f", path + "/Contents/MacOS/"]).status === 0
  )
if (install && running())
  throw Error("Quit Cast Rapid first, then install again.")
const version =
  (signedRelease && process.env.CHOP_RELEASE_VERSION) ||
  require("./package.json").version
if (!/^\d+\.\d+\.\d+$/.test(version))
  throw Error("Expected a stable Mac version")
const keychain = process.env.CHOP_SIGNING_KEYCHAIN
const profile = process.env.CHOP_NOTARY_PROFILE || "Motionsmith"
let identity
if (signedRelease) {
  if (process.arch !== "arm64")
    throw Error("The Mac release channel requires Apple silicon.")
  const identities = execFileSync(
    "security",
    ["find-identity", "-v", "-p", "codesigning"],
    { encoding: "utf8" }
  )
  const matches = Array.from(
    identities.matchAll(/"(Developer ID Application: [^"]+)"/g),
    (m) => m[1]
  )
  identity =
    process.env.CHOP_SIGN_IDENTITY || (matches.length === 1 && matches[0])
  if (!matches.includes(identity))
    throw Error(
      "Install a valid Developer ID Application identity. If several are available set CHOP_SIGN_IDENTITY to the exact name."
    )
  execFileSync(
    "xcrun",
    [
      "notarytool",
      "history",
      "--keychain-profile",
      profile,
      ...(keychain ? ["--keychain", keychain] : []),
    ],
    { stdio: ["ignore", "ignore", "inherit"] }
  )
}
const buildStamp = () => {
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
  try {
    return (
      git("rev-parse", "--short=8", "HEAD") +
      (git("status", "--porcelain", "--", ".") ? "+" : "")
    )
  } catch {
    return "unknown"
  }
}
const tmp = await mkdtemp(join(tmpdir(), "chop-build-"))
const releases = resolve(root, "../../release")
const out = install
  ? join(tmp, "out")
  : resolve(releases, signedRelease ? "v" + version : ".")
const dir = join(tmp, "app")
const run = (cmd, args, cwd = tmp) =>
  execFileSync(cmd, args, { cwd, stdio: "inherit" })
try {
  execFileSync("bun", ["run", "build"], {
    cwd: root,
    stdio: "inherit",
  })
  await mkdir(dir)
  for (const file of await readdir(root))
    if (
      file.endsWith(".cjs") ||
      ["style-name.mjs", "dist", "kit"].includes(file)
    )
      await cp(join(root, file), join(dir, file), { recursive: true })
  for (const file of ["LICENSE", "NOTICE.md"])
    await cp(resolve(root, "../..", file), join(dir, file))
  const dependencies = Object.fromEntries(
    [
      "@hyperframes/sdk",
      "@hyperframes/player",
      "hyperframes",
      "ai",
      "@ai-sdk/openai-compatible",
      "@ai-sdk/anthropic",
      "parse5",
      "smol-toml",
      "onnxruntime-node",
      "phonemizer",
      "sherpa-onnx-node",
    ].map((name) => [
      name,
      require("./node_modules/" + name + "/package.json").version,
    ])
  )
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      name: "motionsmith-desktop",
      productName: "Motionsmith",
      main: "main.cjs",
      version,
      // Says exactly which build this is, here and on a connected iPhone.
      build: buildStamp(),
      signedRelease,
      dependencies,
    })
  )
  run(
    "bun",
    ["install", "--production", "--ignore-scripts", "--linker", "hoisted"],
    dir
  )
  // This package holds every platform's engine. Keep the one for this Mac.
  const engine = join(dir, "node_modules/onnxruntime-node/bin")
  const own = join("napi-v6/darwin", process.arch)
  for (const name of ["onnxruntime_binding.node", "libonnxruntime.1.dylib"])
    if (process.arch === "arm64")
      await cp(join(engine, own, name), join(tmp, "engine", own, name))
  await rm(engine, { recursive: true })
  if (process.arch === "arm64")
    await cp(join(tmp, "engine"), engine, { recursive: true })
  await packageMedia(dir, tmp, signedRelease)
  // Packager picks up the sibling .icon and .icns together. Keep builds
  // working with just Command Line Tools, which lack Icon Composer.
  const composer = join(root, "native/Motionsmith.icon")
  if (
    Number.parseInt(release(), 10) >= 25 &&
    spawnSync("xcrun", ["--find", "ictool"]).status === 0
  ) {
    await cp(composer, join(tmp, "Motionsmith.icon"), { recursive: true })
  }
  const mark = await readFile(join(composer, "Assets/Motionsmith.svg"), "utf8")
  const icon = join(tmp, "Motionsmith.iconset")
  await mkdir(icon)
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const px = size * scale
      // Keep the mark slightly larger at small Finder sizes in the .icns.
      const width = px <= 32 ? 920 : 824
      const inset = (1024 - width) / 2
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1024 1024">
        <defs>
          <linearGradient id="enamel" x2=".18" y2="1">
            <stop stop-color="#fff"/><stop offset="1" stop-color="#eeeef2"/>
          </linearGradient>
        </defs>
        <path fill="url(#enamel)" stroke="#dedee2" stroke-width="3"
          d="M386 100H638C736 100 785 100 834 126Q876 148 898 190C924 239 924 288 924 386V638C924 736 924 785 898 834Q876 876 834 898C785 924 736 924 638 924H386C288 924 239 924 190 898Q148 876 126 834C100 785 100 736 100 638V386C100 288 100 239 126 190Q148 148 190 126C239 100 288 100 386 100Z"/>
        <g transform="translate(${inset} ${inset}) scale(${width / 1024})">${mark}</g>
      </svg>`
      await writeFile(
        join(
          icon,
          "icon_" + size + "x" + size + (scale === 2 ? "@2x" : "") + ".png"
        ),
        new Resvg(svg).render().asPng()
      )
    }
  run("iconutil", ["-c", "icns", icon])
  const [folder] = await packager({
    dir,
    out,
    platform: "darwin",
    arch: process.arch,
    electronVersion: require("electron/package.json").version,
    icon: join(tmp, "Motionsmith.icns"),
    overwrite: true,
    name: "Cast Rapid",
    appBundleId: require("./brand.cjs").bundleId,
    appVersion: version,
    extendInfo: { LSMinimumSystemVersion: "14.0" },
    ...(signedRelease && {
      osxSign: { identity, continueOnError: false, hardenedRuntime: true },
      osxNotarize: { keychainProfile: profile, ...(keychain && { keychain }) },
    }),
    appCategoryType: "public.app-category.video",
    prune: false,
    asar: false,
  })
  const app = join(folder, "Cast Rapid.app")
  if (!signedRelease) run("codesign", ["--force", "--deep", "--sign", "-", app])
  run("codesign", ["--verify", "--deep", "--strict", app])
  if (signedRelease) {
    run("xcrun", ["stapler", "validate", app])
    run("spctl", ["--assess", "--type", "execute", "--verbose=2", app])
  }
  if (install) {
    if (running()) throw Error("Quit Cast Rapid first, then install again.")
    // Copy beside the old app first, so a failed copy never leaves none.
    const next = "/Applications/.Cast Rapid-next.app"
    await rm(next, { recursive: true, force: true })
    run("ditto", [app, next])
    await rm(installed, { recursive: true, force: true })
    await rename(next, installed)
    run("codesign", ["--verify", "--deep", "--strict", installed])
    await rm(former, { recursive: true, force: true })
    await rm(join(releases, "Cast Rapid-darwin-" + process.arch), {
      recursive: true,
      force: true,
    })
    console.log("Installed " + installed)
  } else await distribute(app)
} finally {
  await rm(tmp, { recursive: true, force: true })
}

async function distribute(app) {
  const zip = join(
    out,
    signedRelease ? asset : "Cast-Rapid-" + process.arch + ".zip"
  )
  await rm(zip, { force: true })
  run("ditto", ["-c", "-k", "--keepParent", app, zip])
  const installer = signedRelease
    ? "Cast-Rapid-mac-arm64.dmg"
    : "Cast-Rapid-" + process.arch + ".dmg"
  const dmg = join(out, installer)
  await rm(dmg, { force: true })
  await buildInstaller(app, tmp, dmg)
  if (signedRelease) {
    run("codesign", ["--sign", identity, "--timestamp", dmg])
    run("xcrun", [
      "notarytool",
      "submit",
      dmg,
      "--wait",
      "--keychain-profile",
      profile,
      ...(keychain ? ["--keychain", keychain] : []),
    ])
    run("xcrun", ["stapler", "staple", dmg])
    run("xcrun", ["stapler", "validate", dmg])
    run("spctl", [
      "--assess",
      "--type",
      "open",
      "--context",
      "context:primary-signature",
      dmg,
    ])
  }
  run("hdiutil", ["verify", dmg])
  const mount = join(tmp, "mounted")
  run("hdiutil", [
    "attach",
    "-nobrowse",
    "-readonly",
    "-mountpoint",
    mount,
    dmg,
  ])
  try {
    run("codesign", [
      "--verify",
      "--deep",
      "--strict",
      join(mount, "Cast Rapid.app"),
    ])
    run("test", ["-s", join(mount, ".DS_Store")])
    run("test", ["-s", join(mount, ".background.tiff")])
    if ((await readlink(join(mount, "Applications"))) !== "/Applications")
      throw Error("The installer needs an Applications shortcut")
  } finally {
    run("hdiutil", ["detach", mount])
  }
  if (signedRelease) {
    const installerHash = createHash("sha256")
      .update(await readFile(dmg))
      .digest("hex")
    const bytes = await readFile(zip)
    const sha = createHash("sha256").update(bytes).digest("hex")
    await writeFile(
      join(out, "SHA256SUMS"),
      sha + "  " + asset + "\n" + installerHash + "  " + installer + "\n"
    )
    await writeFile(
      join(out, "releases.json"),
      JSON.stringify(manifest(version, sha, bytes.length), null, 2)
    )
  }
  console.log(app)
}
