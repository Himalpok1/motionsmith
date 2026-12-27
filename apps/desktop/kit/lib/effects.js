// Effects for footage of a person or a product. `effects add` puts one of these
// in a cut for you:
//
//   <div class="clip" id="word-1" data-effect="BehindWord" data-start="2"
//        data-duration="3" data-track-index="5" data-accent="#ffd400">FOCUS</div>
//
// The words are the element's own text, one item per line. Every frame is a
// function of time, so preview, stills and export match. Cutouts and head
// positions come from the files `effects add` writes to edit/fx/.
;(() => {
  const effects = {}
  const define = (name, setup) => (effects[name] = setup)
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, t) => a + (b - a) * t
  const part = (t, start, length) => clamp((t - start) / length)
  const out = (t) => 1 - Math.pow(1 - t, 4)
  const into = (t) => t * t * t
  const both = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2)
  const back = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2)
  const random = (seed) => {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const px = (n) => Math.round(n * 100) / 100 + "px"
  // Black or white, whichever is easier to read on a colour.
  function inkOn(color) {
    const n = parseInt(color.slice(1), 16)
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) =>
      Math.pow(v / 255, 2.2)
    )
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? "#111114" : "#ffffff"
  }

  const root = document.querySelector("[data-composition-id]")
  if (!root) return
  const W = Number(root.getAttribute("data-width")) || 1920
  const H = Number(root.getAttribute("data-height")) || 1080
  const u = Math.min(W, H) / 1080
  const tall = H > W
  const number = (el, name, other = 0) => {
    const value = parseFloat(el.getAttribute(name))
    return Number.isFinite(value) ? value : other
  }

  // ---- Footage and cutouts -------------------------------------------------

  const tracks = (window.fxTracks = window.fxTracks || [])
  const waiting = []
  for (const track of tracks)
    track.images = track.masks.map((data) => {
      if (!data) return null
      const image = new Image()
      image.src = "data:image/png;base64," + data
      waiting.push(image.decode().catch(() => {}))
      return image
    })
  const footage = [
    ...root.querySelectorAll("video[data-start]:not([data-effect] *)"),
  ]
  const touched = new Set()

  function active(time) {
    return footage.filter((el) => {
      const start = number(el, "data-start")
      return (
        time >= start - 0.001 &&
        time < start + number(el, "data-duration", Infinity) - 0.001
      )
    })
  }
  function trackFor(el, time) {
    const src = (el.getAttribute("src") || "").replace(/^\.\//, "")
    const at =
      number(el, "data-playback-start", number(el, "data-media-start")) +
      (time - number(el, "data-start")) * number(el, "data-playback-rate", 1)
    for (const track of tracks) {
      if (track.src !== src) continue
      const i = Math.round((at - track.start) * track.rate)
      if (i >= -2 && i < track.masks.length + 2)
        return { track, i: clamp(i, 0, track.masks.length - 1) }
    }
  }
  // Where the picture really is on the stage, before an effect moves it.
  function pictureOf(el, size) {
    const stage = root.getBoundingClientRect()
    const box = el.getBoundingClientRect()
    const k = W / (stage.width || W)
    const rect = {
      x: (box.left - stage.left) * k,
      y: (box.top - stage.top) * k,
      w: box.width * k,
      h: box.height * k,
    }
    const fit = getComputedStyle(el).objectFit
    if (!size || !rect.w || !rect.h || fit === "fill") return rect
    const ratios = [rect.w / size[0], rect.h / size[1]]
    const s = fit === "cover" ? Math.max(...ratios) : Math.min(...ratios)
    const w = size[0] * s,
      h = size[1] * s
    return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h }
  }

  // ---- One effect ----------------------------------------------------------

  // Shared by the effects drawn in one frame: how the footage is moved, and
  // where the head and the cutout end up because of it.
  let frame
  const place = (box) => ({
    x: box.x * frame.s + frame.x,
    y: box.y * frame.s + frame.y,
    w: box.w * frame.s,
    h: box.h * frame.s,
  })

  function create(host) {
    const name = host.getAttribute("data-effect")
    const setup = effects[name]
    if (!setup) {
      console.error("Unknown effect: " + name)
      return
    }
    // The words stay in the page as plain text, so they can be edited like any
    // caption. What the viewer sees is drawn beside them.
    const shadow = host.attachShadow({ mode: "open" })
    const style = document.createElement("style")
    style.textContent =
      ":host{position:absolute;inset:0;margin:0;pointer-events:none}*{box-sizing:border-box;margin:0}div,span,svg,img{position:absolute;display:block}.flow,.flow *{position:relative}svg{overflow:visible}"
    shadow.append(style)
    const lines = host.textContent
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
    const accent = /^#[0-9a-f]{6}$/i.test(host.getAttribute("data-accent"))
      ? host.getAttribute("data-accent")
      : "#ffd400"
    const duration = number(host, "data-duration", 3)
    const masked = []
    const c = {
      host,
      lines,
      accent,
      ink: inkOn(accent),
      duration,
      display: `"${host.getAttribute("data-font") || "Archivo Black"}", Inter, sans-serif`,
      text: "Inter, system-ui, sans-serif",
      title: host.getAttribute("data-title") || "",
      add(parent, tag, css = "", content) {
        const el = /^(svg|path|circle|g|line|rect|filter)$/.test(tag)
          ? document.createElementNS("http://www.w3.org/2000/svg", tag)
          : document.createElement(tag)
        if (css) el.style.cssText = css
        if (content != null) el.textContent = content
        ;(parent || shadow).append(el)
        return el
      },
      // A full-frame layer. "behind" is hidden by the person, "only" shows on
      // the person alone.
      layer(kind, css = "") {
        const el = c.add(null, "div", "inset:0;overflow:hidden;" + css)
        if (kind) masked.push({ el, kind })
        return el
      },
      // Shrink text until it fits. Repeated once the fonts have loaded.
      fit(el, width, size, height = Infinity) {
        const run = () => {
          el.style.fontSize = "100px"
          const { offsetWidth: w, offsetHeight: h } = el
          if (w && h)
            el.style.fontSize = px(
              Math.min(size, (100 * width) / w, (100 * height) / h)
            )
        }
        refit.push(run)
        run()
      },
      head: () => place(frame.head),
      picture: () => place(frame.picture),
      hasHead: () => frame.known,
      // Zoom around a point and move, on top of what other effects do.
      move({ s = 1, at = [W / 2, H / 2], x = 0, y = 0 }) {
        frame.x = (frame.x - at[0]) * s + at[0] + x
        frame.y = (frame.y - at[1]) * s + at[1] + y
        frame.s *= s
      },
      // Keep a zoomed picture covering the stage.
      cover() {
        const p = place(frame.picture)
        if (p.w >= W) frame.x -= Math.max(0, p.x) + Math.min(0, p.x + p.w - W)
        if (p.h >= H) frame.y -= Math.max(0, p.y) + Math.min(0, p.y + p.h - H)
      },
      filter: (value) => frame.filters.push(value),
      crop: (radius) => (frame.crop = radius),
      // A calm place for a card of this size: beside the head if there is
      // room, otherwise under the chin, otherwise above. Chosen once, from the
      // whole stretch the effect covers, so cards don't jump around.
      beside(w, h) {
        const m = 70 * u
        const b = c.area
        const left = b.x - m,
          right = W - b.x - b.w - m
        const y = clamp(b.y + b.h * 0.55 - h / 2, m, H - h - m)
        const gap = 40 * u
        if (Math.max(left, right) >= w + gap)
          return right >= left
            ? { x: b.x + b.w + (right - w + gap) / 2, y, side: 1 }
            : { x: m + (left - w - gap) / 2, y, side: -1 }
        const low = tall ? H * 0.78 : H - m
        const under = b.y + b.h + gap
        if (under + h <= low)
          return {
            x: (W - w) / 2,
            y: Math.min(low - h, under + 60 * u),
            side: 0,
          }
        if (b.y - gap - h >= m)
          return { x: (W - w) / 2, y: b.y - gap - h, side: 0 }
        return { x: (W - w) / 2, y: Math.min(under, H - h - m), side: 0 }
      },
      exit: (t, length = 0.3) => 1 - into(part(t, duration - length, length)),
    }
    const refit = []
    let draw
    return {
      host,
      name,
      start: number(host, "data-start"),
      duration,
      refit: () => refit.forEach((run) => run()),
      moves: setup.moves,
      prepare() {
        // The area the head covers from start to end of this effect.
        const boxes = []
        const start = number(host, "data-start")
        for (let t = 0; t <= duration; t += Math.max(0.1, duration / 24)) {
          const info = look(start + Math.min(t, duration - 0.02))
          if (info.known) boxes.push(info.head)
        }
        const box = boxes.length
          ? {
              x: Math.min(...boxes.map((b) => b.x)),
              y: Math.min(...boxes.map((b) => b.y)),
              r: Math.max(...boxes.map((b) => b.x + b.w)),
              b: Math.max(...boxes.map((b) => b.y + b.h)),
            }
          : null
        c.area = box
          ? { x: box.x, y: box.y, w: box.r - box.x, h: box.b - box.y }
          : standIn()
        draw = setup(c)
      },
      draw: (t) => draw(t),
      mask() {
        for (const { el, kind } of masked) {
          const { hit } = frame
          const data = hit && hit.track.masks[hit.i]
          if (!data) {
            // Without a cutout this would cover the person's face.
            el.style.visibility = "hidden"
            continue
          }
          const p = place(frame.picture)
          const url = `url("data:image/png;base64,${data}")`
          el.style.visibility = ""
          Object.assign(
            el.style,
            kind === "behind"
              ? {
                  maskImage: url + ", linear-gradient(#000, #000)",
                  maskMode: "luminance, alpha",
                  maskComposite: "exclude",
                  maskRepeat: "no-repeat, no-repeat",
                  maskSize: `${px(p.w)} ${px(p.h)}, 100% 100%`,
                  maskPosition: `${px(p.x)} ${px(p.y)}, 0 0`,
                }
              : {
                  maskImage: url,
                  maskMode: "luminance",
                  maskRepeat: "no-repeat",
                  maskSize: `${px(p.w)} ${px(p.h)}`,
                  maskPosition: `${px(p.x)} ${px(p.y)}`,
                }
          )
        }
      },
    }
  }

  const standIn = () => ({
    x: W * (tall ? 0.32 : 0.41),
    y: H * 0.2,
    w: W * (tall ? 0.36 : 0.18),
    h: H * (tall ? 0.24 : 0.34),
  })
  function look(time) {
    const shots = active(time)
    let shot = shots[0],
      hit
    for (const el of shots) {
      hit = trackFor(el, time)
      if (hit) {
        shot = el
        break
      }
    }
    const picture = shot
      ? pictureOf(
          shot,
          hit?.track.size ||
            (shot.videoWidth ? [shot.videoWidth, shot.videoHeight] : null)
        )
      : { x: 0, y: 0, w: W, h: H }
    const box = hit?.track.head[hit.i]
    return {
      shots,
      hit,
      picture,
      known: !!box,
      head: box
        ? {
            x: picture.x + box[0] * picture.w,
            y: picture.y + box[1] * picture.h,
            w: box[2] * picture.w,
            h: box[3] * picture.h,
          }
        : standIn(),
    }
  }

  // ---- Every frame ---------------------------------------------------------

  const hosts = [...root.querySelectorAll("[data-effect]")]
  let list = []
  function release() {
    for (const el of touched) {
      el.style.transform = ""
      el.style.filter = ""
      el.style.clipPath = ""
    }
    touched.clear()
  }
  function render(time) {
    const now = list.filter(
      (e) => time >= e.start - 0.001 && time < e.start + e.duration + 0.001
    )
    release()
    if (!now.length) return
    frame = { ...look(time), s: 1, x: 0, y: 0, filters: [], crop: 0 }
    // Effects that move the footage go first, so the rest follow it.
    now.sort((a, b) => Number(!!b.moves) - Number(!!a.moves))
    for (const effect of now)
      effect.draw(clamp(time - effect.start, 0, effect.duration))
    for (const effect of now) effect.mask()
    if (frame.s === 1 && !frame.x && !frame.y && !frame.filters.length) return
    const stage = root.getBoundingClientRect()
    const k = W / (stage.width || W)
    for (const el of frame.shots) {
      const box = el.getBoundingClientRect()
      const cx = (box.left - stage.left + box.width / 2) * k
      const cy = (box.top - stage.top + box.height / 2) * k
      const own = el.offsetWidth ? (box.width * k) / el.offsetWidth : 1
      const tx = ((frame.s - 1) * cx + frame.x) / own
      const ty = ((frame.s - 1) * cy + frame.y) / own
      el.style.transform = `translate(${px(tx)}, ${px(ty)}) scale(${frame.s})`
      el.style.filter = frame.filters.join(" ")
      if (frame.crop)
        el.style.clipPath = `inset(0 round ${px(frame.crop / frame.s / own)})`
      touched.add(el)
      // Export shows a still in place of the video and can copy its styles from
      // the frame before. Move the still too, so it never trails the graphics.
      const still = el.nextElementSibling
      if (still?.classList.contains("__render_frame__")) {
        still.style.transform = el.style.transform
        still.style.filter = el.style.filter
        still.style.clipPath = el.style.clipPath
        touched.add(still)
      }
    }
  }

  // ---- The effects ---------------------------------------------------------

  define("BehindWord", (c) => {
    const words = c.lines.length ? c.lines.slice(0, 3) : ["WORD"]
    const back_ = c.layer("behind")
    const size = tall ? 0.94 : 0.92
    const row = Math.min(H * (tall ? 0.2 : 0.5), (H * 0.86) / words.length)
    const items = words.map((word) => {
      const el = c.add(
        back_,
        "div",
        `left:50%;top:0;white-space:nowrap;line-height:.86;letter-spacing:-.03em;font-family:${c.display};color:${c.accent}`,
        word
      )
      c.fit(el, W * size, 620 * u, row * 1.15)
      return el
    })
    const a = c.area
    // Upright video has room above the head, wide video has room beside it.
    const middle = tall
      ? Math.max(H * 0.1 + (row * words.length) / 2, a.y - row * 0.05)
      : clamp(a.y + a.h * 0.42, (row * words.length) / 2, H * 0.62)
    return (t) => {
      const head = c.head()
      const drift = ((head.x + head.w / 2 - W / 2) / W) * -60 * u
      items.forEach((el, i) => {
        const p = out(part(t, i * 0.09, 0.55))
        const y = middle + (i - (words.length - 1) / 2) * row
        el.style.transform = `translate(-50%, -50%) translate(${px(drift)}, ${px(y + (1 - p) * 260 * u)}) scale(${mix(0.86, 1 + 0.04 * (t / c.duration), p)})`
        el.style.opacity = part(t, i * 0.09, 0.12) * c.exit(t, 0.22)
      })
    }
  })

  define("Spotlight", (c) => {
    const dark = c.layer("behind")
    const room = c.add(dark, "div", "inset:0")
    const word =
      c.lines[0] &&
      c.add(
        dark,
        "div",
        `left:50%;white-space:nowrap;line-height:1;letter-spacing:-.02em;font-family:${c.display};color:#fff;text-shadow:0 0 ${px(18 * u)} ${c.accent},0 0 ${px(70 * u)} ${c.accent},0 0 ${px(150 * u)} ${c.accent}`,
        c.lines[0]
      )
    if (word) c.fit(word, W * 0.9, 430 * u, H * (tall ? 0.16 : 0.42))
    const lit = c.layer("only", "mix-blend-mode:soft-light")
    return (t) => {
      const h = c.head()
      // A failing lamp: two flickers, then darkness.
      const flicker = [0.75, 0.15, 0.9, 0.35][Math.floor(t / 0.06)] ?? 1
      const on = flicker * c.exit(t, 0.35)
      const x = h.x + h.w / 2,
        y = h.y + h.h * 0.6
      room.style.background = `radial-gradient(ellipse ${px(h.w * 2.6)} ${px(h.h * 2.8)} at ${px(x)} ${px(y)}, rgba(10,10,18,.8), rgba(5,5,10,.95))`
      room.style.opacity = on
      lit.style.background = `radial-gradient(ellipse ${px(h.w * 2)} ${px(h.h * 2)} at ${px(x)} ${px(h.y)}, rgba(255,240,214,.55), rgba(0,0,10,.75))`
      lit.style.opacity = on
      if (word) {
        const glow =
          t < 0.45
            ? 0
            : ([0.8, 0.1, 1, 0.5][Math.floor((t - 0.45) / 0.07)] ?? 1)
        word.style.top = px(
          tall
            ? Math.max(H * 0.07, c.area.y - word.offsetHeight * 0.8)
            : c.area.y + c.area.h * 0.35 - word.offsetHeight / 2
        )
        word.style.transform = "translateX(-50%)"
        word.style.opacity = glow * c.exit(t, 0.35)
      }
    }
  })

  const isPicture = (line) => /\.(png|jpe?g|webp|avif|svg)$/i.test(line)
  define("Orbit", (c) => {
    const items = c.lines.length ? c.lines.slice(0, 8) : ["One", "Two", "Three"]
    const far = c.layer("behind"),
      near = c.layer()
    const wide = (tall ? 290 : 350) * u
    const card = (parent, line) => {
      const el = c.add(
        parent,
        "div",
        `width:${px(wide)};left:0;top:0;border-radius:${px(26 * u)};box-shadow:0 ${px(18 * u)} ${px(44 * u)} rgba(0,0,0,.32);overflow:hidden;background:#fff`
      )
      if (isPicture(line)) {
        const image = c.add(
          el,
          "img",
          `position:relative;width:100%;height:${px(wide * 1.2)};object-fit:cover`
        )
        image.src = line
      } else
        c.add(
          el,
          "div",
          `position:relative;padding:${px(30 * u)} ${px(18 * u)};text-align:center;font:900 ${px(50 * u)}/1.08 ${c.text};letter-spacing:-.02em;color:#15151a;border-top:${px(12 * u)} solid ${c.accent}`,
          line
        )
      return el
    }
    const pairs = items.map((line) => [card(far, line), card(near, line)])
    return (t) => {
      const h = c.head()
      const cx = h.x + h.w / 2,
        cy = h.y + h.h * 0.5
      const rx = Math.min(W * (tall ? 0.36 : 0.32), h.w * 1.1 + wide * 0.8)
      // The near side passes under the chin and the far side over the hair, so
      // the face is always clear.
      const ry = h.h * 0.5 + 115 * u
      pairs.forEach((pair, i) => {
        const p = back(part(t, i * 0.06, 0.6)) * c.exit(t)
        const angle =
          (i / pairs.length) * Math.PI * 2 +
          t * 1.15 -
          (1 - out(part(t, 0, 0.9))) * 2.4
        const z = Math.sin(angle)
        const x = cx + Math.cos(angle) * rx * p,
          y = cy + z * ry
        const s = mix(0.62, 1.02, (z + 1) / 2) * Math.max(0, p)
        pair.forEach((el, front) => {
          el.style.visibility = Number(z >= 0) === front ? "" : "hidden"
          el.style.zIndex = Math.round(z * 50) + 50
          el.style.transform = `translate(${px(x)}, ${px(y)}) translate(-50%, -50%) scale(${s}) rotate(${Math.cos(angle) * 5}deg)`
          el.style.filter = front ? "" : `brightness(${mix(0.72, 1, z + 1)})`
        })
      })
    }
  })

  const punch = (c) => {
    const word =
      c.lines[0] &&
      c.add(
        null,
        "div",
        `left:50%;white-space:nowrap;line-height:1;letter-spacing:-.02em;font-family:${c.display};color:${c.ink};background:${c.accent};padding:.14em .3em .18em;border-radius:.14em`,
        c.lines[0]
      )
    if (word) c.fit(word, W * 0.8, 130 * u)
    return (t) => {
      const h = c.head()
      const p =
        out(part(t, 0, 0.22)) * (1 - both(part(t, c.duration - 0.28, 0.28)))
      c.move({
        s: 1 + p * (0.32 + 0.05 * (t / c.duration)),
        at: [h.x + h.w / 2, h.y + h.h * 0.55],
      })
      c.cover()
      if (!word) return
      const now = c.head()
      word.style.top = px(
        Math.min(H * (tall ? 0.72 : 0.84), now.y + now.h + 90 * u)
      )
      word.style.transform = `translateX(-50%) scale(${mix(1.5, 1, out(part(t, 0.08, 0.2)))}) rotate(-2deg)`
      word.style.opacity = part(t, 0.08, 0.06) * c.exit(t, 0.15)
    }
  }
  punch.moves = true
  define("PunchIn", punch)

  const push = (c) => {
    const blur = c.layer("behind")
    const line =
      c.lines[0] &&
      c.add(
        null,
        "div",
        `left:8%;right:8%;bottom:${tall ? 26 : 11}%;text-align:center;font:500 ${px(76 * u)}/1.2 "EB Garamond", Georgia, serif;color:#fff;text-shadow:0 2px ${px(24 * u)} rgba(0,0,0,.65)`,
        c.lines.join(" ")
      )
    return (t) => {
      const p = both(part(t, 0, c.duration))
      const h = c.head()
      c.move({ s: 1 + 0.2 * p, at: [h.x + h.w / 2, h.y + h.h * 0.5] })
      c.cover()
      const amount = 16 * u * part(t, 0, c.duration * 0.7) * c.exit(t, 0.25)
      blur.style.backdropFilter = `blur(${px(amount)}) brightness(${1 - amount / (55 * u)})`
      if (line) line.style.opacity = part(t, 0.4, 0.6) * c.exit(t)
    }
  }
  push.moves = true
  define("SlowPush", push)

  const lock = (c) => {
    const svg = c.add(null, "svg", "inset:0;width:100%;height:100%")
    const stroke = `fill:none;stroke:${c.accent};stroke-width:${px(7 * u)};stroke-linecap:square;filter:drop-shadow(0 0 ${px(8 * u)} rgba(0,0,0,.35))`
    const corners = [0, 1, 2, 3].map(() => c.add(svg, "path", stroke))
    const sweep = c.add(svg, "path", stroke + ";stroke-width:" + px(3 * u))
    const tag = c.add(
      null,
      "div",
      `left:0;top:0;white-space:nowrap;padding:${px(12 * u)} ${px(20 * u)};background:${c.accent};color:${c.ink};font:700 ${px(32 * u)}/1.2 "IBM Plex Mono", monospace`
    )
    const label = c.lines[0] || "LOCKED ON"
    return (t) => {
      const on = out(part(t, 0.1, 0.4)),
        gone = c.exit(t, 0.25)
      const at = c.head()
      c.move({
        s: 1 + 0.16 * on * gone,
        at: [at.x + at.w / 2, at.y + at.h / 2],
        x: (W / 2 - at.x - at.w / 2) * 0.35 * on * gone,
      })
      c.cover()
      const h = c.head()
      const grow = mix(2.1, 1.28, on)
      const w = Math.max(h.w, h.h * 0.8) * grow,
        g = h.h * mix(1.9, 1.16, on)
      const x = h.x + h.w / 2 - w / 2,
        y = h.y + h.h / 2 - g / 2
      const arm = 62 * u
      const blink = t < 0.75 && t > 0.5 && Math.floor(t / 0.06) % 2 ? 0.25 : 1
      corners.forEach((path, i) => {
        const sx = i % 2 ? -1 : 1,
          sy = i > 1 ? -1 : 1
        const px0 = i % 2 ? x + w : x,
          py0 = i > 1 ? y + g : y
        path.setAttribute(
          "d",
          `M${px0 + sx * arm} ${py0}H${px0}V${py0 + sy * arm}`
        )
      })
      const scan = (t * 0.8) % 1
      sweep.setAttribute(
        "d",
        `M${x + 12 * u} ${y + g * scan}H${x + w - 12 * u}`
      )
      sweep.style.opacity =
        0.55 * Math.sin(scan * Math.PI) * part(t, 0.6, 0.3) * gone
      svg.style.opacity = part(t, 0, 0.15) * blink * gone
      tag.textContent = label.slice(
        0,
        Math.ceil(label.length * part(t, 0.45, 0.35))
      )
      tag.style.opacity = t < 0.45 ? 0 : gone
      tag.style.transform = `translate(${px(clamp(x, 30 * u, W - tag.offsetWidth - 30 * u))}, ${px(Math.min(H - 90 * u, y + g + 22 * u))})`
    }
  }
  lock.moves = true
  define("LockOn", lock)

  // White card used by several effects.
  const panel = `background:#fff;color:#15151a;box-shadow:0 1px 0 rgba(255,255,255,.6) inset,0 ${px(26 * u)} ${px(70 * u)} rgba(0,0,0,.3);border-radius:${px(34 * u)}`
  define("TickList", (c) => {
    const items = c.lines.length
      ? c.lines.slice(0, 6)
      : ["First", "Second", "Third"]
    const width = Math.min(W * 0.84, 640 * u)
    const box = c.add(
      null,
      "div",
      `left:0;top:0;width:${px(width)};padding:${px(34 * u)} ${px(38 * u)};${panel}`
    )
    if (c.title)
      c.add(
        box,
        "div",
        `position:relative;font:900 ${px(52 * u)}/1.1 ${c.text};letter-spacing:-.03em;margin-bottom:${px(20 * u)}`,
        c.title
      )
    const rows = items.map((line) => {
      const row = c.add(
        box,
        "div",
        `position:relative;display:flex;align-items:center;gap:${px(22 * u)};padding:${px(13 * u)} 0;font:700 ${px(44 * u)}/1.15 ${c.text};letter-spacing:-.02em`
      )
      const tick = c.add(
        row,
        "svg",
        `position:relative;flex:none;width:${px(50 * u)};height:${px(50 * u)}`
      )
      tick.setAttribute("viewBox", "0 0 50 50")
      const disc = c.add(
        tick,
        "circle",
        `fill:${c.accent};stroke:${c.accent};stroke-width:3`
      )
      disc.setAttribute("cx", 25)
      disc.setAttribute("cy", 25)
      const mark = c.add(
        tick,
        "path",
        `fill:none;stroke:${c.ink};stroke-width:5.5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:32`
      )
      mark.setAttribute("d", "M14 26l8 8 14-17")
      const ring = c.add(
        tick,
        "circle",
        "fill:none;stroke:#c9c9d2;stroke-width:3.5"
      )
      ring.setAttribute("cx", 25)
      ring.setAttribute("cy", 25)
      ring.setAttribute("r", 22)
      c.add(row, "span", "position:relative", line)
      return { row, disc, mark, ring }
    })
    let spot
    return (t) => {
      spot = c.beside(width, box.offsetHeight)
      const p = out(part(t, 0, 0.45)),
        gone = c.exit(t)
      box.style.transform = `translate(${px(spot.x + (1 - p) * spot.side * 160 * u)}, ${px(spot.y + (1 - p) * (spot.side ? 0 : 160 * u))}) scale(${mix(0.94, 1, p) * mix(0.96, 1, gone)})`
      box.style.opacity = part(t, 0, 0.15) * gone
      const first = 0.55,
        gap = Math.max(0.2, (c.duration - first - 0.9) / rows.length)
      rows.forEach(({ row, disc, mark, ring }, i) => {
        const at = first + i * gap
        const k = part(t, at, 0.28)
        row.style.opacity = mix(0.45, 1, part(t, at, 0.15))
        disc.setAttribute("r", Math.max(0.01, 23.5 * back(k)))
        ring.style.opacity = 1 - k
        mark.style.strokeDashoffset = 32 * (1 - out(part(t, at + 0.08, 0.25)))
        mark.style.opacity = k > 0.2 ? 1 : 0
      })
    }
  })

  define("BigNumber", (c) => {
    const [value = "100%", label = ""] = c.lines
    const match = value.match(/^(\D*)([\d.,]*\d)(.*)$/) || [
      value,
      "",
      "0",
      value,
    ]
    const digits = (match[2].split(".")[1] || "").length
    const target = parseFloat(match[2].replaceAll(",", "")) || 0
    const width = Math.min(W * 0.86, 600 * u),
      height = 440 * u
    const box = c.add(
      null,
      "div",
      `left:0;top:0;width:${px(width)};height:${px(height)};overflow:hidden;border-radius:${px(40 * u)};background:rgba(18,18,26,.62);backdrop-filter:blur(${px(26 * u)}) saturate(1.4);border:${px(2 * u)} solid rgba(255,255,255,.22);color:#fff;box-shadow:0 ${px(26 * u)} ${px(70 * u)} rgba(0,0,0,.35)`
    )
    const figure = c.add(
      box,
      "div",
      `left:${px(40 * u)};top:${px(30 * u)};white-space:nowrap;font:900 ${px(150 * u)}/1.05 ${c.text};letter-spacing:-.055em;font-variant-numeric:tabular-nums`
    )
    const show = (n) =>
      match[1] +
      n.toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        useGrouping: match[2].includes(",") || target >= 10000,
      }) +
      match[3]
    figure.textContent = show(target)
    c.fit(figure, width - 80 * u, 150 * u)
    c.add(
      box,
      "div",
      `left:${px(42 * u)};right:${px(40 * u)};top:${px(192 * u)};font:700 ${px(38 * u)}/1.2 ${c.text};letter-spacing:-.01em;color:rgba(255,255,255,.88)`,
      label
    )
    // The line is decoration. It carries no scale, so it claims nothing.
    const svg = c.add(
      box,
      "svg",
      `left:0;bottom:0;width:100%;height:${px(170 * u)}`
    )
    svg.setAttribute("viewBox", "0 0 600 170")
    svg.setAttribute("preserveAspectRatio", "none")
    const curve = "M0 148C90 142 130 150 200 118S330 108 400 74 520 62 600 18"
    const fill = c.add(svg, "path", `fill:${c.accent};opacity:.2`)
    fill.setAttribute("d", curve + "V170H0Z")
    const line = c.add(
      svg,
      "path",
      `fill:none;stroke:${c.accent};stroke-width:9;stroke-linecap:round`
    )
    line.setAttribute("d", curve)
    line.setAttribute("pathLength", 1)
    line.style.strokeDasharray = 1
    return (t) => {
      const spot = c.beside(width, height)
      const p = back(part(t, 0, 0.5)),
        gone = c.exit(t)
      const k = out(part(t, 0.25, Math.min(1.5, c.duration * 0.5)))
      figure.textContent = show(target * k)
      line.style.strokeDashoffset = 1 - k
      fill.style.clipPath = `inset(0 ${100 - 100 * k}% 0 0)`
      box.style.transform = `translate(${px(spot.x)}, ${px(spot.y + (1 - p) * 90 * u)}) scale(${mix(0.8, 1, p) * mix(0.94, 1, gone)})`
      box.style.opacity = part(t, 0, 0.14) * gone
    }
  })

  const stamp = (c) => {
    const id = "rough"
    const svg = c.add(null, "svg", "width:0;height:0")
    const filter = c.add(svg, "filter")
    filter.id = id
    filter.innerHTML =
      '<feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="7" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -5 4.3"/><feComposite in="d" operator="in"/>'
    const el = c.add(
      null,
      "div",
      `left:0;top:0;white-space:nowrap;line-height:1;letter-spacing:.02em;font-family:${c.display};color:${c.accent};padding:.2em .34em .24em;border:.13em solid ${c.accent};border-radius:.16em;background:rgba(255,255,255,.86);filter:url(#${id})`,
      c.lines[0] || "APPROVED"
    )
    c.fit(el, W * (tall ? 0.8 : 0.5), 200 * u)
    return (t) => {
      const p = part(t, 0, 0.13)
      const shake = t > 0.13 ? Math.exp(-(t - 0.13) * 11) : 0
      const r = (n) => Math.sin(t * n) * shake * 17 * u
      if (shake > 0.01) c.move({ s: 1 + 0.035 * shake, x: r(83), y: r(67) })
      if (shake > 0.01) c.cover()
      const a = c.area
      const y = clamp(
        a.y + a.h + el.offsetHeight * 0.95,
        H * 0.3,
        H * (tall ? 0.72 : 0.84)
      )
      el.style.transform = `translate(${px(W / 2 + r(71))}, ${px(y + r(59))}) translate(-50%, -50%) rotate(${mix(-22, -9, p)}deg) scale(${mix(3.4, 1, into(p))})`
      el.style.opacity = part(t, 0, 0.07) * c.exit(t, 0.2)
    }
  }
  stamp.moves = true
  define("Stamp", stamp)

  define("NameTag", (c) => {
    const [name = "Your name", role = ""] = c.lines
    const x = tall ? 60 * u : 110 * u
    const box = c.add(
      null,
      "div",
      `left:${px(x)};bottom:${px(tall ? H * 0.27 : 110 * u)};`
    )
    const bar = c.add(
      box,
      "div",
      `left:0;bottom:0;width:${px(12 * u)};background:${c.accent}`
    )
    const clip = c.add(
      box,
      "div",
      `position:relative;margin-left:${px(12 * u)};overflow:hidden`
    )
    const body = c.add(
      clip,
      "div",
      `position:relative;background:#15151a;color:#fff;padding:${px(22 * u)} ${px(44 * u)} ${px(24 * u)} ${px(30 * u)}`
    )
    const first = c.add(
      body,
      "div",
      `position:relative;white-space:nowrap;font:900 ${px(64 * u)}/1.1 ${c.text};letter-spacing:-.035em`,
      name
    )
    c.fit(first, W - x * 2 - 90 * u, 64 * u)
    const second =
      role &&
      c.add(
        body,
        "div",
        `position:relative;white-space:nowrap;margin-top:${px(6 * u)};font:700 ${px(34 * u)}/1.2 ${c.text};color:${c.accent}`,
        role
      )
    return (t) => {
      const gone = both(part(t, c.duration - 0.4, 0.4))
      const k = both(part(t, 0.16, 0.45)) * (1 - gone)
      bar.style.height =
        100 * out(part(t, 0, 0.3)) * (1 - part(gone, 0.8, 0.2)) + "%"
      body.style.transform = `translateX(${-101 * (1 - k)}%)`
      ;[first, second].forEach((el, i) => {
        if (!el) return
        const p = out(part(t, 0.38 + i * 0.09, 0.4))
        el.style.transform = `translateX(${px((1 - p) * -50 * u)})`
        el.style.opacity = p
      })
    }
  })

  define("ChatPop", (c) => {
    const items = c.lines.length
      ? c.lines.slice(0, 5)
      : ["Is it ready?", "> Nearly"]
    const width = Math.min(W * 0.84, 660 * u)
    const box = c.add(null, "div", `left:0;top:0;width:${px(width)}`)
    const rows = items.map((line) => {
      const mine = line.startsWith(">")
      const row = c.add(
        box,
        "div",
        `position:relative;display:flex;justify-content:${mine ? "flex-end" : "flex-start"};padding:${px(9 * u)} 0`
      )
      const bubble = c.add(
        row,
        "div",
        `position:relative;max-width:86%;padding:${px(20 * u)} ${px(30 * u)};border-radius:${px(38 * u)};border-bottom-${mine ? "right" : "left"}-radius:${px(9 * u)};font:700 ${px(44 * u)}/1.2 ${c.text};letter-spacing:-.015em;box-shadow:0 ${px(12 * u)} ${px(34 * u)} rgba(0,0,0,.24);transform-origin:${mine ? 100 : 0}% 100%;${mine ? `background:${c.accent};color:${c.ink}` : "background:#fff;color:#15151a"}`
      )
      const words = c.add(
        bubble,
        "span",
        "position:relative",
        line.replace(/^>\s*/, "")
      )
      const dots = [0, 1, 2].map((i) =>
        c.add(
          bubble,
          "div",
          `left:${px((34 + i * 26) * u)};top:50%;width:${px(16 * u)};height:${px(16 * u)};margin-top:${px(-8 * u)};border-radius:50%;background:currentColor`
        )
      )
      return { bubble, words, dots }
    })
    return (t) => {
      const spot = c.beside(width, box.offsetHeight)
      const gone = c.exit(t)
      box.style.transform = `translate(${px(spot.x)}, ${px(spot.y)}) scale(${mix(0.95, 1, gone)})`
      box.style.opacity = gone
      const gap = Math.max(0.35, Math.min(1.1, (c.duration - 1) / rows.length))
      rows.forEach(({ bubble, words, dots }, i) => {
        const local = t - i * gap
        const think = Math.min(0.42, gap * 0.45)
        const p = back(part(local, 0, 0.3)),
          said = local > think
        bubble.style.transform = `scale(${Math.max(0, p) * (said ? 1 + 0.05 * Math.exp(-(local - think) * 14) : 0.92)})`
        bubble.style.opacity = local > 0 ? 1 : 0
        words.style.opacity = said ? 1 : 0
        dots.forEach((dot, j) => {
          dot.style.opacity = said
            ? 0
            : 0.35 + 0.5 * Math.max(0, Math.sin(local * 16 - j))
        })
      })
    }
  })

  const split = (c) => {
    const card = c.add(
      null,
      "div",
      `left:0;top:0;overflow:hidden;background:${c.accent};color:${c.ink};${tall ? `width:100%;height:${px(H * 0.42)}` : `width:${px(W * 0.46)};height:100%`}`
    )
    const pad = 80 * u
    const w = (tall ? W : W * 0.46) - pad * 2,
      h = (tall ? H * 0.42 : H) - pad * 2.2
    const lines = c.lines.length ? c.lines.slice(0, 5) : ["Say it", "big"]
    const block = c.add(
      card,
      "div",
      `left:${px(pad)};${tall ? `bottom:${px(pad * 0.8)}` : "top:50%"};white-space:nowrap;line-height:.94;letter-spacing:-.035em;font-family:${c.display}`
    )
    const rows = lines.map((line) => {
      const row = c.add(
        block,
        "div",
        "position:relative;overflow:hidden;padding:.05em .06em .1em 0"
      )
      return c.add(row, "div", "position:relative", line)
    })
    c.fit(block, w, 210 * u, h)
    return (t) => {
      const p =
        both(part(t, 0, 0.5)) * (1 - both(part(t, c.duration - 0.45, 0.45)))
      card.style.transform = tall
        ? `translateY(${px(-H * 0.42 * (1 - p))})`
        : `translateX(${px(-W * 0.46 * (1 - p))})`
      const a = c.area
      if (tall) c.move({ y: Math.max(0, H * 0.42 + 90 * u - a.y) * p })
      else c.move({ x: Math.max(0, W * 0.73 - a.x - a.w / 2) * p })
      if (!tall) block.style.transform = "translateY(-50%)"
      rows.forEach((row, i) => {
        row.style.transform = `translateY(${110 * (1 - out(part(t, 0.32 + i * 0.09, 0.5)))}%)`
      })
    }
  }
  split.moves = true
  define("SplitHeadline", split)

  const paper = (c) => {
    const sheet = c.add(
      null,
      "div",
      `inset:0;background-color:#f3efe6;background-image:radial-gradient(rgba(30,30,40,.16) ${px(2.4 * u)}, transparent ${px(2.9 * u)});background-size:${px(38 * u)} ${px(38 * u)}`
    )
    const shade = c.add(
      null,
      "div",
      `left:0;top:0;box-shadow:0 ${px(30 * u)} ${px(80 * u)} rgba(40,30,20,.34),0 0 0 ${px(13 * u)} #fff`
    )
    const label = c.add(
      null,
      "div",
      `left:50%;white-space:nowrap;line-height:1.05;letter-spacing:-.03em;font-family:${c.display};color:#17171c`,
      c.lines[0] || ""
    )
    c.fit(label, W * 0.84, 104 * u)
    const small = c.add(
      null,
      "div",
      `left:50%;white-space:nowrap;font:700 ${px(38 * u)}/1.2 ${c.text};color:#17171c;background:${c.accent};color:${c.ink};padding:.3em .7em .34em;border-radius:9em`,
      c.lines[1] || ""
    )
    return (t) => {
      const p =
        both(part(t, 0, 0.55)) * (1 - both(part(t, c.duration - 0.45, 0.45)))
      const s = mix(1, tall ? 0.6 : 0.62, p)
      const text = c.lines.length ? 1 : 0
      c.move({
        s,
        at: [W / 2, H * (tall ? 0.4 : 0.5)],
        y: -p * text * (tall ? 0 : 66 * u),
      })
      const r = 36 * u * p
      c.crop(r)
      const f = c.picture()
      const x = Math.max(0, f.x),
        y = Math.max(0, f.y)
      const w = Math.min(W, f.x + f.w) - x,
        h = Math.min(H, f.y + f.h) - y
      // Paper everywhere except a rounded window for the footage.
      sheet.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z")`
      Object.assign(shade.style, {
        width: px(w),
        height: px(h),
        borderRadius: px(r),
        opacity: part(p, 0.02, 0.2),
        transform: `translate(${px(x)}, ${px(y)})`,
      })
      const k = out(part(t, 0.45, 0.45)) * (p > 0.99 ? 1 : part(p, 0.55, 0.45))
      label.style.top = px(y + h + 52 * u)
      label.style.transform = `translate(-50%, ${px((1 - k) * 60 * u)})`
      label.style.opacity = k
      const j = back(part(t, 0.7, 0.35)) * part(p, 0.7, 0.3)
      small.style.top = px(y - 34 * u)
      small.style.transform = `translate(-50%, 0) rotate(-3deg) scale(${c.lines[1] ? Math.max(0, j) : 0})`
    }
  }
  paper.moves = true
  define("PaperCard", paper)

  define("MarkerLoop", (c) => {
    const svg = c.add(null, "svg", "inset:0;width:100%;height:100%")
    const pen = `fill:none;stroke:${c.accent};stroke-width:${px(15 * u)};stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1`
    const loop = c.add(svg, "path", pen),
      arrow = c.add(svg, "path", pen),
      tip = c.add(svg, "path", pen)
    for (const path of [loop, arrow, tip]) path.setAttribute("pathLength", 1)
    const note = c.add(
      null,
      "div",
      `left:0;top:0;text-align:center;line-height:1;font:900 ${px(76 * u)}/1.02 Nunito, ${c.text};letter-spacing:-.02em;color:${c.accent};text-shadow:0 ${px(3 * u)} ${px(20 * u)} rgba(0,0,0,.45)`,
      c.lines[0] || ""
    )
    if (c.lines[0]) {
      note.style.whiteSpace = "nowrap"
      c.fit(note, tall ? W * 0.8 : 520 * u, 84 * u)
    }
    return (t) => {
      const h = c.head()
      const gone = c.exit(t, 0.2)
      // Redrawn a few times a second, like a hand-drawn animation.
      const wobble = random(11 + (Math.floor(t * 7) % 4))
      const cx = h.x + h.w / 2,
        cy = h.y + h.h / 2
      const rx = Math.max(h.w, h.h * 0.72) * 0.68 + 24 * u,
        ry = h.h * 0.6 + 24 * u
      const points = []
      for (let i = 0; i <= 44; i++) {
        const a = -2.2 + (i / 44) * Math.PI * 4.15
        const grow = 1 + i * 0.0028 + (wobble() - 0.5) * 0.02
        points.push([
          cx + Math.cos(a) * rx * grow,
          cy + Math.sin(a) * ry * grow,
        ])
      }
      let d = `M${points[0]}`
      for (let i = 1; i < points.length - 1; i++)
        d += `Q${points[i]} ${(points[i][0] + points[i + 1][0]) / 2} ${(points[i][1] + points[i + 1][1]) / 2}`
      loop.setAttribute("d", d)
      loop.style.strokeDashoffset = 1 - both(part(t, 0, 0.7))
      svg.style.opacity = gone
      const show = !!c.lines[0]
      arrow.style.visibility = tip.style.visibility = show ? "" : "hidden"
      if (!show) return
      const w = note.offsetWidth,
        g = note.offsetHeight
      let nx, ny, from, to
      if (!tall) {
        const right = W - c.area.x - c.area.w > c.area.x
        const s = right ? 1 : -1
        nx = clamp(
          cx + s * (rx + 190 * u) - (right ? 0 : w),
          60 * u,
          W - w - 60 * u
        )
        ny = Math.max(60 * u, cy - ry * 0.9)
        from = [right ? nx - 14 * u : nx + w + 14 * u, ny + g * 0.6]
        to = [cx + s * rx * 1.13, cy - ry * 0.35]
      } else {
        nx = (W - w) / 2
        ny = Math.min(H * 0.74 - g, cy + ry + 230 * u)
        from = [W / 2 + 40 * u, ny - 16 * u]
        to = [cx + 10 * u, cy + ry * 1.17]
      }
      const bend = tall
        ? [from[0] + 34 * u, from[1] - 70 * u]
        : [(from[0] + to[0]) / 2, from[1] - 20 * u]
      arrow.setAttribute("d", `M${from}Q${bend} ${to}`)
      const angle = Math.atan2(to[1] - bend[1], to[0] - bend[0])
      const wing = (a) => [
        to[0] - Math.cos(angle + a) * 44 * u,
        to[1] - Math.sin(angle + a) * 44 * u,
      ]
      tip.setAttribute("d", `M${wing(0.6)}L${to}L${wing(-0.6)}`)
      arrow.style.strokeDashoffset = 1 - both(part(t, 0.85, 0.3))
      arrow.style.opacity = t > 0.85 ? 1 : 0
      tip.style.strokeDashoffset = 1 - part(t, 1.12, 0.14)
      tip.style.opacity = t > 1.12 ? 1 : 0
      const p = back(part(t, 0.65, 0.35))
      note.style.transform = `translate(${px(nx)}, ${px(ny)}) rotate(-4deg) scale(${Math.max(0, p)})`
      note.style.opacity = part(t, 0.65, 0.1) * gone
    }
  })

  const poster = (c) => {
    const wall = c.layer("behind")
    const fill = c.add(wall, "div", `inset:0;background:${c.accent}`)
    const dots = c.add(
      wall,
      "div",
      `inset:0;background-image:radial-gradient(rgba(0,0,0,.2) 30%, transparent 32%);background-size:${px(20 * u)} ${px(20 * u)};mask-image:linear-gradient(to top, #000, transparent 65%)`
    )
    const word = c.lines[0] || "NOW"
    const count = tall ? 7 : 3
    const rows = Array.from({ length: count }, (_, i) => {
      const solid = i === (tall ? 1 : 0)
      const el = c.add(
        wall,
        "div",
        `left:50%;top:0;white-space:nowrap;line-height:.84;letter-spacing:-.04em;font-family:${c.display};${solid ? `color:${c.ink}` : `color:transparent;-webkit-text-stroke:${px(4 * u)} ${c.ink}`}`,
        word
      )
      c.fit(el, W * 0.96, (H / count) * 1.2, (H / count) * 1.06)
      return el
    })
    return (t) => {
      const p = both(part(t, 0, 0.32)),
        gone = 1 - both(part(t, c.duration - 0.3, 0.3))
      const on = Math.min(p, gone)
      c.filter(
        `grayscale(${on}) contrast(${1 + 0.32 * on}) brightness(${1 + 0.04 * on})`
      )
      fill.style.clipPath = dots.style.clipPath =
        gone < 1
          ? `inset(0 0 0 ${100 - 100 * gone}%)`
          : `inset(0 ${100 - 100 * p}% 0 0)`
      rows.forEach((el, i) => {
        const k = out(part(t, 0.18 + i * 0.07, 0.45))
        const side = i % 2 ? -1 : 1
        const y = ((i + 0.5) * H) / count
        el.style.transform = `translate(-50%, -50%) translate(${px(side * ((1 - k) * W * 0.7 + (t / c.duration - 0.5) * 60 * u))}, ${px(y)})`
        el.style.opacity = gone < 1 ? part(gone, 0.4, 0.5) : 1
      })
    }
  }
  poster.moves = true
  define("PosterPop", poster)

  const count = (c) => {
    const items = c.lines.length ? c.lines : ["3", "2", "1"]
    const each = c.duration / items.length
    const size = (tall ? 400 : 540) * u
    const box = c.add(
      null,
      "div",
      `left:0;top:0;width:${px(size)};height:${px(size)}`
    )
    const svg = c.add(box, "svg", "inset:0;width:100%;height:100%")
    svg.setAttribute("viewBox", "0 0 100 100")
    const circle = (css, radius) => {
      const el = c.add(svg, "circle", css)
      el.setAttribute("cx", 50)
      el.setAttribute("cy", 50)
      el.setAttribute("r", radius)
      el.setAttribute("pathLength", 1)
      return el
    }
    circle("fill:rgba(12,12,18,.72)", 49)
    const ring = circle(
      `fill:none;stroke:${c.accent};stroke-width:6;stroke-dasharray:1;transform:rotate(-90deg);transform-origin:50px 50px`,
      44
    )
    const figures = items.map((line) => {
      const el = c.add(
        box,
        "div",
        `left:50%;top:50%;white-space:nowrap;line-height:.9;font-family:${c.display};color:#fff`,
        line
      )
      c.fit(el, size * 0.66, 330 * u, size * 0.62)
      return el
    })
    return (t) => {
      const n = Math.min(items.length - 1, Math.floor(t / each)),
        local = t - n * each
      const h = c.head()
      // Each count nudges the picture in, then lets it settle.
      const beat = Math.exp(-local * 9) * c.exit(t, 0.18)
      c.move({ s: 1 + 0.06 * beat, at: [h.x + h.w / 2, h.y + h.h / 2] })
      c.cover()
      const spot = c.beside(size, size)
      box.style.transform = `translate(${px(spot.x)}, ${px(spot.y)}) scale(${mix(0.6, 1, back(part(t, 0, 0.3))) * (1 + 0.09 * beat)})`
      box.style.opacity = part(t, 0, 0.1) * c.exit(t, 0.18)
      ring.style.strokeDashoffset = part(local, 0, each)
      figures.forEach((el, i) => {
        el.style.visibility = i === n ? "" : "hidden"
        el.style.transform = `translate(-50%, -50%) scale(${mix(1.7, 1, out(part(local, 0, 0.22)))})`
        el.style.opacity = part(local, 0, 0.08)
      })
    }
  }
  count.moves = true
  define("Countdown", count)

  // ---- Start ---------------------------------------------------------------

  let time = 0
  const setAll = () => {
    for (const effect of list) effect.prepare()
  }
  list = hosts.map(create).filter(Boolean)
  setAll()
  // Export waits for this before it captures the first frame.
  const hf = (window.__hf = window.__hf || {})
  hf.buildReady = hf.buildReady || {}
  hf.buildReady.effects = (async () => {
    await Promise.all(waiting)
    await Promise.all(
      list.flatMap(({ host }) =>
        [
          `400 40px "${host.getAttribute("data-font") || "Archivo Black"}"`,
          "700 40px Inter",
          "900 40px Inter",
          "900 40px Nunito",
          "700 40px 'IBM Plex Mono'",
          "400 40px 'EB Garamond'",
        ].map((font) => document.fonts.load(font).catch(() => {}))
      )
    )
    for (const effect of list) effect.refit()
    render(time)
  })()
  window.addEventListener("hf-seek", (event) => {
    time = event.detail.time
    render(time)
  })
  render(0)
})()
