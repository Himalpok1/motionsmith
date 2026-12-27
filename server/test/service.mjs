// Runs the real service on this computer with a pretend GitHub beside it.
import { spawn, spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
export const php =
  process.env.CAST_RAPID_PHP ||
  [resolve(root, "../../.tools/php/php")].find((file) => existsSync(file)) ||
  "php"
export const available = () => spawnSync(php, ["-v"]).status === 0

const listen = (server) =>
  new Promise((done) =>
    server.listen(0, "127.0.0.1", () => done(server.address().port))
  )

export async function start({ admins = [1] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "cast-rapid-service-"))
  // What the pretend GitHub says next, and what it was asked.
  const github = { person: null, error: "authorization_pending", asked: [] }
  const fake = createServer((request, response) => {
    let body = ""
    request.on("data", (data) => (body += data))
    request.on("end", () => {
      github.asked.push({
        path: request.url,
        body: Object.fromEntries(new URLSearchParams(body)),
        token: request.headers.authorization,
      })
      const reply =
        request.url === "/login/device/code"
          ? {
              device_code: "device-1",
              user_code: "WDJB-MJHT",
              interval: 1,
              expires_in: 900,
            }
          : request.url === "/login/oauth/access_token"
            ? github.person
              ? { access_token: "github-token" }
              : { error: github.error }
            : github.person
      response.setHeader("Content-Type", "application/json")
      response.end(JSON.stringify(reply))
    })
  })
  const address = "http://127.0.0.1:" + (await listen(fake))
  const data = join(dir, "private")
  mkdirSync(data)
  writeFileSync(
    join(data, "config.php"),
    `<?php return ['client_id' => 'test-client', 'admins' => [${admins}], 'github' => '${address}', 'github_api' => '${address}'];`
  )
  const spare = createServer()
  const port = await listen(spare)
  await new Promise((done) => spare.close(done))
  const server = spawn(php, ["-S", "127.0.0.1:" + port, "-t", root], {
    env: {
      ...process.env,
      CAST_RAPID_CONFIG: join(data, "config.php"),
      PHP_CLI_SERVER_WORKERS: "4",
    },
    detached: true,
    stdio: ["ignore", "ignore", "pipe"],
  })
  let log = ""
  server.stderr.on("data", (text) => (log += text))
  const url = `http://127.0.0.1:${port}/styles`
  for (let n = 0; ; n++) {
    if (await fetch(url + "/styles.css").catch(() => null)) break
    if (n > 100) throw Error("The service didn’t start. " + log)
    await new Promise((done) => setTimeout(done, 50))
  }
  return {
    url,
    data,
    github,
    problems: () =>
      log
        .split("\n")
        .filter(
          (l) =>
            /PHP |Cast Rapid styles:/.test(l) && !/Development Server/.test(l)
        ),
    stop() {
      try {
        process.kill(-server.pid)
      } catch {
        // Already gone.
      }
      fake.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
