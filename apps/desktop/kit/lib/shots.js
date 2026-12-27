// Ready-made scenes for motion graphics. `shots add` puts one in a cut for you:
//
//   <div class="clip" id="title-slam-1" data-shot="TitleSlam" data-start="0"
//        data-duration="2.5" data-track-index="0" data-bg="#f3efe6"
//        data-ink="#111114" data-accent="#e63322" data-font="Inter">MAKE
//   IT MOVE</div>
//
// The words are the element's own text, one item per line. Every frame is a
// function of time, so preview, stills and export match.
;(() => {
  const shots = {}
  // `usual` is the length a shot is timed for. Shorter ones play faster, longer
  // ones hold their finished state.
  const define = (name, usual, setup) => (shots[name] = { usual, setup })
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, t) => a + (b - a) * t
  const part = (t, start, length) => clamp((t - start) / length)
  const out = (t) => 1 - Math.pow(1 - t, 4)
  const into = (t) => t * t * t
  const both = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2)
  const back = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2)
  const px = (n) => Math.round(n * 100) / 100 + "px"
  const move = (x, y) => `translate(${px(x)}, ${px(y)})`

  const rgb = (hex) => {
    const n = parseInt(hex.slice(1), 16)
    return [n >> 16, (n >> 8) & 255, n & 255]
  }
  const blend = (a, b, t) => {
    const to = rgb(b)
    return (
      "#" +
      rgb(a)
        .map((v, i) => Math.round(mix(v, to[i], t)).toString(16))
        .map((v) => v.padStart(2, "0"))
        .join("")
    )
  }
  const light = (hex) => {
    const [r, g, b] = rgb(hex).map((v) => Math.pow(v / 255, 2.2))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
    return (high + 0.05) / (low + 0.05)
  }
  const inkOn = (color) =>
    contrast(color, "#111114") >= contrast(color, "#ffffff")
      ? "#111114"
      : "#ffffff"

  const root = document.querySelector("[data-composition-id]")
  if (!root) return
  const W = Number(root.getAttribute("data-width")) || 1920
  const H = Number(root.getAttribute("data-height")) || 1080
  const u = Math.min(W, H) / 1080
  const tall = H > W
  const M = 110 * u
  const number = (el, name, other = 0) => {
    const value = parseFloat(el.getAttribute(name))
    return Number.isFinite(value) ? value : other
  }
  const picture = /^[^\n]+\.(png|jpe?g|webp|avif|gif|svg)$/i
  const single = ["Archivo Black", "League Gothic"]
  const lighter = ["Oswald", "EB Garamond", "IBM Plex Mono", "JetBrains Mono"]
  lighter.push("Space Mono", "Open Sans", "Source Code Pro")
  const heavy = (font) =>
    single.includes(font) ? 400 : lighter.includes(font) ? 700 : 900

  // "Label: 42%" is a label with a value. A value keeps its own symbols.
  function entry(line) {
    const at = line.lastIndexOf(":")
    const label = at < 0 ? line : line.slice(0, at).trim()
    return { label, ...figure(at < 0 ? "" : line.slice(at + 1).trim()) }
  }
  function figure(text) {
    const m = text.match(/^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(.*)$/)
    if (!m) return { text, value: 0, show: () => text }
    const places = m[2].split(".")[1]?.length || 0
    const commas = m[2].includes(",")
    const value = Number(m[2].replaceAll(",", ""))
    const show = (v) => {
      const [whole, rest] = Math.abs(v).toFixed(places).split(".")
      return (
        m[1] +
        (v < 0 ? "-" : "") +
        (commas ? whole.replace(/\B(?=(\d{3})+$)/g, ",") : whole) +
        (rest ? "." + rest : "") +
        m[3]
      )
    }
    return { text, value, show }
  }
  // A smooth line through points, without overshooting them.
  function curve(points, level) {
    return points
      .map(([x, y], i) => {
        if (!i) return `M${x} ${y}`
        const [a, b] = points[i - 1]
        const across = level || Math.abs(x - a) >= Math.abs(y - b)
        return across
          ? `C${(a + x) / 2} ${b} ${(a + x) / 2} ${y} ${x} ${y}`
          : `C${a} ${(b + y) / 2} ${x} ${(b + y) / 2} ${x} ${y}`
      })
      .join("")
  }

  const waiting = []

  function create(host) {
    const name = host.getAttribute("data-shot")
    const shot = shots[name]
    if (!shot) {
      console.error("Unknown shot: " + name)
      return
    }
    // The words stay in the page as plain text, so they can be edited like any
    // caption. What the viewer sees is drawn beside them.
    const shadow = host.attachShadow({ mode: "open" })
    const style = document.createElement("style")
    // The page's own text settings would move or restyle the shot's words.
    const plain = `text-align:left;text-transform:none;letter-spacing:normal;word-spacing:normal;line-height:normal;font-style:normal;font-weight:400;white-space:normal;text-indent:0;text-shadow:none`
      .replace(/(;|$)/g, "!important$1")
    style.textContent = `:host{position:absolute;left:0;top:0;width:${W}px;height:${H}px;margin:0;pointer-events:none;${plain}}*{box-sizing:border-box;margin:0}div,svg,img{position:absolute;display:block}span{display:inline-block}.flow,.flow div{position:relative}svg{overflow:visible}`
    shadow.append(style)
    const frame = document.createElement("div")
    frame.style.cssText = "inset:0;overflow:hidden"
    shadow.append(frame)
    const color = (key, other) => {
      const value = host.getAttribute("data-" + key)
      return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : other
    }
    const bg = color("bg", "#f3efe6")
    const ink = color("ink", inkOn(bg))
    const accent = color("accent", "#e63322")
    // Checks read the colour of the words in the page, which nobody sees.
    host.style.color = ink
    const font = host.getAttribute("data-font") || "Inter"
    const real = number(host, "data-duration", shot.usual)
    const pace = Math.min(1, real / shot.usual)
    const refit = []
    const c = {
      host,
      lines: host.textContent
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      title: host.getAttribute("data-title") || "",
      bg,
      ink,
      accent,
      onAccent: inkOn(accent),
      // The accent, unless it would vanish into the background.
      pop: contrast(accent, bg) >= 2 ? accent : ink,
      soft: blend(bg, ink, 0.1),
      rule: blend(bg, ink, 0.24),
      dim: blend(bg, ink, 0.7),
      duration: real / pace,
      display: `font-family:"${font}",Inter,sans-serif;font-weight:${heavy(font)};`,
      body: "font-family:Inter,system-ui,sans-serif;",
      mono: `font-family:"IBM Plex Mono",monospace;`,
      add(parent, tag, css = "", content) {
        const el = /^(svg|path|circle|g|line|rect|polygon)$/.test(tag)
          ? document.createElementNS("http://www.w3.org/2000/svg", tag)
          : document.createElement(tag)
        if (css) el.style.cssText = css
        if (content != null) el.textContent = content
        ;(parent || frame).append(el)
        return el
      },
      // The painted background, and a stage above it that drifts closer.
      paint: (css = "") =>
        c.add(null, "div", `inset:0;overflow:hidden;background:${bg};${css}`),
      stage() {
        c.paint()
        const el = c.add(null, "div", "inset:0")
        c.drift = el
        return el
      },
      svg(parent) {
        const el = c.add(
          parent,
          "svg",
          `left:0;top:0;width:${W}px;height:${H}px`
        )
        el.setAttribute("viewBox", `0 0 ${W} ${H}`)
        return el
      },
      // A line that can be drawn on with strokeDashoffset from 1 to 0.
      path(parent, d, css) {
        const el = c.add(
          parent,
          "path",
          "fill:none;stroke-linecap:round;stroke-linejoin:round;" + css
        )
        el.setAttribute("d", d)
        el.setAttribute("pathLength", 1)
        el.style.strokeDasharray = "1 2"
        return el
      },
      circle(parent, x, y, r, css) {
        const el = c.add(parent, "circle", css)
        el.setAttribute("cx", x)
        el.setAttribute("cy", y)
        el.setAttribute("r", r)
        return el
      },
      // Shrink text until it fits. Repeated once the fonts have loaded.
      fit(el, width, size, height = Infinity) {
        // A counting number is measured at its final value.
        const full = el.childElementCount ? null : el.textContent
        const run = () => {
          const now = el.textContent
          if (full !== null) el.textContent = full
          el.style.fontSize = "100px"
          const { offsetWidth: w, offsetHeight: h } = el
          if (full !== null) el.textContent = now
          if (w && h)
            el.style.fontSize = px(
              Math.min(size, (100 * width) / w, (100 * height) / h)
            )
        }
        refit.push(run)
        run()
        return el
      },
      // Wrapped text at the largest size that fits a box.
      wrap(el, width, height, size, least = 32 * u) {
        el.style.textWrap ||= "balance"
        const run = () => {
          el.style.width = px(width)
          let now = size
          for (; now > least; now *= 0.94) {
            el.style.fontSize = px(now)
            if (el.offsetHeight <= height && el.scrollWidth <= width + 1) break
          }
        }
        refit.push(run)
        run()
        return el
      },
      // Give several texts the smallest size among them.
      match(els) {
        const run = () => {
          const size = Math.min(
            ...els.map((el) => parseFloat(el.style.fontSize))
          )
          for (const el of els) el.style.fontSize = px(size)
        }
        refit.push(run)
        run()
      },
      // One line of display type, placed by its centre or its left edge.
      type(parent, text, css = "") {
        return c.add(
          parent,
          "div",
          `white-space:nowrap;line-height:1;letter-spacing:-.03em;color:${ink};${c.display}${css}`,
          text
        )
      },
      // Words that rise out of their own masks. Returns the moving parts.
      words(parent, text) {
        return text.split(/\s+/).map((word, i) => {
          if (i) parent.append(" ")
          const mask = c.add(
            parent,
            "span",
            "overflow:hidden;vertical-align:top;padding:.1em .08em;margin:-.1em -.08em"
          )
          return c.add(mask, "span", "", word)
        })
      },
      image(parent, src, css) {
        const el = c.add(parent, "img", "object-fit:cover;" + css)
        el.src = src
        waiting.push(el.decode().catch(() => {}))
        return el
      },
      heading(parent) {
        if (!c.title) return () => {}
        const el = c.type(
          parent,
          c.title,
          `left:${px(M)};top:${px(tall ? 200 * u : 84 * u)};white-space:normal;line-height:1.04;`
        )
        c.wrap(el, W - 2 * M, 190 * u, 84 * u)
        return (t) => {
          const p = out(part(t, -0.25, 0.7))
          el.style.transform = move((p - 1) * 80 * u, 0)
          el.style.opacity = mix(0.2, 1, p)
        }
      },
      // Pictures come first in the text of shots that show them.
      split() {
        return {
          pictures: c.lines.filter((line) => picture.test(line)),
          words: c.lines.filter((line) => !picture.test(line)),
        }
      },
    }
    let draw
    return {
      host,
      font,
      start: number(host, "data-start"),
      duration: real,
      refit: () => refit.forEach((run) => run()),
      prepare: () => (draw = shot.setup(c)),
      draw(t) {
        if (c.drift)
          c.drift.style.transform = `scale(${1 + 0.025 * clamp(t / real)})`
        draw(t / pace)
      },
    }
  }

  // ---- Titles --------------------------------------------------------------

  define("TitleSlam", 2.5, (c) => {
    c.paint()
    const shake = c.add(null, "div", "inset:0")
    const lines = c.lines.slice(0, 4)
    const row = Math.min(
      (H * (tall ? 0.6 : 0.84)) / lines.length,
      (tall ? 420 : 470) * u
    )
    const items = lines.map((line, i) =>
      c.fit(
        c.type(
          shake,
          line,
          `left:50%;top:50%;line-height:.9;letter-spacing:-.045em;color:${i === lines.length - 1 && i ? c.pop : c.ink}`
        ),
        W - 1.4 * M,
        row * 1.06
      )
    )
    const gap = Math.min(0.42, 1.5 / lines.length)
    return (t) => {
      let jolt = 0
      items.forEach((el, i) => {
        const at = i * gap - 0.1
        const p = out(part(t, at, 0.26))
        const y = (i - (items.length - 1) / 2) * row
        el.style.transform = `translate(-50%, -50%) ${move(0, y)} scale(${mix(1.7, 1 + 0.03 * clamp(t / c.duration), p)})`
        el.style.opacity = part(t, at, 0.08)
        const since = t - at - 0.12
        if (since > 0) jolt = Math.exp(-since * 13) * Math.cos(since * 60)
      })
      shake.style.transform = move(jolt * 5 * u, jolt * 16 * u)
    }
  })

  define("BandStack", 3, (c) => {
    c.paint()
    const lines = c.lines.slice(0, 5)
    const height = Math.min(
      (H * (tall ? 0.56 : 0.8)) / lines.length,
      (tall ? 260 : 270) * u
    )
    const top = (H - height * lines.length) / 2
    const colors = [c.ink, c.accent, c.soft]
    const bands = lines.map((line, i) => {
      const fill = colors[i % 3]
      const right = i % 2 === 1
      const band = c.add(
        null,
        "div",
        `left:${right ? px(M * 0.9) : 0};right:${right ? 0 : px(M * 0.9)};top:${px(top + i * height)};height:${px(height + 1)};background:${fill}`
      )
      const text = c.type(
        band,
        line,
        `top:50%;${right ? `right:${px(M)}` : `left:${px(M)}`};color:${inkOn(fill)}`
      )
      c.fit(text, W - 3 * M, height * 0.78)
      return { band, text, side: right ? 1 : -1 }
    })
    return (t) =>
      bands.forEach(({ band, text, side }, i) => {
        const p = out(part(t, i * 0.14 - 0.24, 0.75))
        const k = out(part(t, i * 0.14 - 0.12, 0.85))
        band.style.transform = move(side * (1 - p) * W * 1.05, 0)
        text.style.transform = `translateY(-50%) ${move(side * (1 - k) * -320 * u - side * 26 * u * (t / c.duration), 0)}`
      })
  })

  define("WordSwap", 4, (c) => {
    const stage = c.stage()
    const [lead, ...rest] = c.lines
    const words = rest.length ? rest.slice(0, 6) : [lead]
    const size = (tall ? 190 : 250) * u
    const block = tall ? H * 0.5 : H * 0.5
    const first = c.fit(
      c.type(
        stage,
        rest.length ? lead : c.title,
        `left:${px(M)};top:${px(block - size * 1.12)};padding-right:.05em`
      ),
      W - 2 * M,
      size
    )
    const slot = c.add(
      stage,
      "div",
      `left:${px(M - 20 * u)};top:${px(block)};width:${px(W - 2 * M + 40 * u)};height:${px(size * 1.3)};overflow:hidden`
    )
    const items = words.map((word) => {
      const el = c.type(
        slot,
        word,
        `left:${px(20 * u)};top:50%;color:${c.pop};padding-right:.05em`
      )
      return c.fit(el, W - 2 * M, size)
    })
    const bar = c.add(
      stage,
      "div",
      `left:${px(M)};top:${px(block + size * 1.42)};width:${px(W - 2 * M)};height:${px(10 * u)};background:${c.ink};transform-origin:left`
    )
    // The last word stays for the longest.
    const each = (c.duration * 0.74) / words.length
    return (t) => {
      const p = out(part(t, -0.2, 0.7))
      first.style.transform = move((p - 1) * 120 * u, 0)
      items.forEach((el, i) => {
        const enter = i ? out(part(t, i * each, 0.4)) : out(part(t, -0.1, 0.5))
        const leave =
          i < items.length - 1 ? into(part(t, (i + 1) * each - 0.12, 0.26)) : 0
        el.style.transform = `translateY(-50%) ${move(0, ((1 - enter) * 1.25 - leave * 1.25) * size)}`
      })
      bar.style.transform = `scaleX(${both(part(t, 0, c.duration * 0.74))})`
    }
  })

  define("EchoTitle", 3, (c) => {
    const stage = c.stage()
    const word = c.lines[0]
    const count = tall ? 5 : 3
    const size = Math.min((tall ? 330 : 380) * u)
    const make = (css) =>
      c.fit(
        c.type(
          stage,
          word,
          `left:50%;top:50%;line-height:.9;letter-spacing:-.045em;${css}`
        ),
        W - 1.6 * M,
        size
      )
    const echoes = Array.from({ length: count * 2 }, (_, i) => {
      const level = Math.floor(i / 2) + 1
      return {
        el: make(
          `color:transparent;-webkit-text-stroke:${px(3 * u)} ${blend(c.bg, level === 1 ? c.pop : c.ink, 1 - level / (count + 1.5))}`
        ),
        level,
        side: i % 2 ? 1 : -1,
      }
    }).reverse()
    const main = make("")
    const note =
      c.lines[1] &&
      c.fit(
        c.add(
          stage,
          "div",
          `left:50%;bottom:${px(tall ? 230 * u : 74 * u)};white-space:nowrap;padding:.5em 1em;background:${c.bg};color:${c.ink};font-weight:700;${c.body}`,
          c.lines[1]
        ),
        W - 2 * M,
        44 * u
      )
    return (t) => {
      const height = main.offsetHeight
      main.style.transform = `translate(-50%, -50%) scale(${mix(0.8, 1, out(part(t, -0.2, 0.6)))})`
      for (const { el, level, side } of echoes) {
        const p = back(part(t, 0.12 + level * 0.09, 0.7))
        const breathe = 1 + 0.05 * Math.sin((t / c.duration) * Math.PI)
        el.style.transform = `translate(-50%, -50%) ${move(0, side * level * p * breathe * height * 0.78)}`
      }
      if (note) {
        const p = out(part(t, 0.9, 0.5))
        note.style.transform = `translateX(-50%) ${move(0, (1 - p) * 60 * u)}`
        note.style.opacity = p
      }
    }
  })

  define("TypeOn", 3.5, (c) => {
    const stage = c.stage()
    const text = c.lines.join("\n")
    const box = c.add(
      stage,
      "div",
      `left:${px(M)};top:50%;white-space:pre-wrap;text-wrap:wrap;line-height:1.12;letter-spacing:-.03em;color:${c.ink};font-weight:700;${c.mono}`
    )
    const letters = [...text].map((letter) => {
      if (letter === "\n") {
        box.append("\n")
        return null
      }
      const el = document.createElement("span")
      el.style.display = "inline"
      el.textContent = letter
      box.append(el)
      return el
    })
    const caret = c.add(
      box,
      "div",
      `left:0;top:0;width:.52em;height:.94em;background:${c.pop}`
    )
    c.wrap(box, W - 2 * M, H * 0.66, (tall ? 120 : 170) * u, 48 * u)
    const time = Math.min(c.duration * 0.62, letters.length * 0.085)
    return (t) => {
      // A few letters are already there, so the first frame says something.
      const seen = Math.min(
        letters.length,
        Math.max(1, Math.round(mix(2, letters.length, part(t, 0, time))))
      )
      letters.forEach((el, i) => {
        if (el) el.style.visibility = i < seen ? "" : "hidden"
      })
      let at = seen - 1
      while (at > 0 && !letters[at]) at--
      const last = letters[at]
      caret.style.transform = move(
        last.offsetLeft + last.offsetWidth + 8 * u,
        last.offsetTop + last.offsetHeight * 0.14
      )
      caret.style.opacity = t < time || Math.floor(t * 2.4) % 2 === 0 ? 1 : 0
      box.style.translate = "0 -50%"
    }
  })

  define("ShapeReveal", 3, (c) => {
    const make = (bg, ink) => {
      const layer = c.add(
        null,
        "div",
        `inset:0;overflow:hidden;background:${bg}`
      )
      const title = c.type(
        layer,
        c.lines[0],
        `left:${px(M)};top:50%;white-space:normal;line-height:.96;letter-spacing:-.045em;color:${ink}`
      )
      c.wrap(title, W - 2 * M, H * (tall ? 0.4 : 0.56), (tall ? 230 : 290) * u)
      const note =
        c.lines[1] &&
        c.add(
          layer,
          "div",
          `left:${px(M)};bottom:${px(tall ? 260 * u : 96 * u)};width:${px(W - 2 * M)};font-size:${px(46 * u)};line-height:1.3;font-weight:700;color:${ink};${c.body}`,
          c.lines[1]
        )
      return { layer, title, note }
    }
    const under = make(c.bg, c.ink)
    const over = make(c.accent, c.onAccent)
    const reach = Math.hypot(W, H)
    const spot = [W * 0.8, H * (tall ? 0.24 : 0.28)]
    return (t) => {
      const small = mix(90 * u, 170 * u, back(part(t, -0.1, 0.5)))
      const r = mix(small, reach, both(part(t, 0.55, 1.05)))
      over.layer.style.clipPath = `circle(${px(r)} at ${px(spot[0])} ${px(spot[1])})`
      const p = out(part(t, -0.2, 0.7))
      for (const { title, note } of [under, over]) {
        title.style.transform = `translateY(-50%) ${move((p - 1) * 140 * u, 0)} scale(${1 + 0.025 * (t / c.duration)})`
        title.style.transformOrigin = "left"
        if (note) {
          const k = out(part(t, 1.1, 0.6))
          note.style.transform = move(0, (1 - k) * 50 * u)
          note.style.opacity = k
        }
      }
    }
  })

  define("WordTunnel", 3, (c) => {
    c.paint()
    const svg = c.svg()
    const rings = Array.from({ length: 9 }, () => {
      const el = c.add(
        svg,
        "rect",
        `fill:none;stroke:${c.rule};stroke-width:${px(5 * u)}`
      )
      return el
    })
    const words = c.lines.slice(0, 6)
    const items = words.map((word, i) =>
      c.fit(
        c.type(
          null,
          word,
          `left:50%;top:50%;color:${i === words.length - 1 && i ? c.pop : c.ink}`
        ),
        W - 1.6 * M,
        (tall ? 300 : 360) * u
      )
    )
    const each = (c.duration * 0.72) / words.length
    return (t) => {
      // Fast at first, then the tunnel eases to a stop with the last word.
      const travel = 3.2 * out(part(t, 0, c.duration * 1.05)) + t * 0.05
      rings.forEach((el, i) => {
        const z = (((i / rings.length + travel) % 1) + 1) % 1
        const s = Math.pow(z, 2.6) * 1.5
        el.setAttribute("x", (W - W * s) / 2)
        el.setAttribute("y", (H - H * s) / 2)
        el.setAttribute("width", W * s)
        el.setAttribute("height", H * s)
        el.style.opacity = part(z, 0.05, 0.4)
      })
      items.forEach((el, i) => {
        const p = out(part(t, i * each - 0.08, 0.42))
        const gone =
          i < items.length - 1 ? into(part(t, (i + 1) * each - 0.2, 0.3)) : 0
        el.style.transform = `translate(-50%, -50%) scale(${mix(0.12, 1, p) + 0.04 * part(t, i * each, each) + gone * 5})`
        el.style.opacity = part(t, i * each - 0.08, 0.12) * (1 - gone)
      })
    }
  })

  define("WordWall", 3, (c) => {
    c.paint("overflow:hidden")
    const tilt = c.add(
      null,
      "div",
      "inset:0;transform:rotate(-6deg) scale(1.2)"
    )
    const word = c.lines[0]
    const count = tall ? 9 : 5
    const height = H / count
    const middle = Math.floor(count / 2)
    const rows = Array.from({ length: count }, (_, i) => {
      const main = i === middle
      const row = c.add(
        tilt,
        "div",
        `left:-20%;right:-20%;top:${px(i * height)};height:${px(height + 1)};${main ? `background:${c.accent}` : ""}`
      )
      const text = c.type(
        row,
        "",
        `top:50%;left:50%;font-size:${px(height * 0.86)};white-space:pre;${main ? `color:${c.onAccent}` : `color:transparent;-webkit-text-stroke:${px(3 * u)} ${blend(c.bg, c.ink, 0.55)}`}`
      )
      const repeat = Math.max(3, Math.ceil(44 / (word.length + 2)) | 1)
      text.textContent = Array(repeat).fill(word).join("  ")
      return { row, text, side: i % 2 ? 1 : -1, main }
    })
    return (t) =>
      rows.forEach(({ row, text, side, main }, i) => {
        const p = out(part(t, Math.abs(i - middle) * 0.07 - 0.1, 0.7))
        const slide = side * ((t / c.duration - 0.5) * (main ? 180 : 420) * u)
        text.style.transform = `translate(-50%, -50%) ${move(slide + side * (1 - p) * W * 0.5, 0)}`
        text.style.opacity = main ? 1 : p
        if (main) row.style.transform = `scaleY(${mix(0.2, 1, p)})`
      })
  })

  define("QuoteLight", 5, (c) => {
    const stage = c.stage()
    const name = c.lines.length > 1 ? c.lines.at(-1) : ""
    const quote = (name ? c.lines.slice(0, -1) : c.lines).join(" ")
    const block = c.add(
      stage,
      "div",
      `left:${px(M)};top:50%;width:${px(W - 2 * M)}`
    )
    block.className = "flow"
    block.style.position = "absolute"
    const mark = c.add(
      block,
      "div",
      `width:${px(150 * u)};height:${px(20 * u)};margin-bottom:${px(56 * u)};background:${c.pop};transform-origin:left`
    )
    const text = c.type(
      block,
      "",
      "white-space:normal;line-height:1.1;letter-spacing:-.025em"
    )
    const words = quote.split(/\s+/).map((word, i) => {
      if (i) text.append(" ")
      return c.add(text, "span", "", word)
    })
    c.wrap(text, W - 2 * M, H * (tall ? 0.48 : 0.56), 164 * u, 54 * u)
    const by =
      name &&
      c.add(
        block,
        "div",
        `margin-top:${px(52 * u)};font-size:${px(48 * u)};line-height:1.2;font-weight:700;color:${c.dim};${c.body}`,
        name.replace(/^[-–—]\s*/, "")
      )
    const time = c.duration * 0.62
    return (t) => {
      mark.style.transform = `scaleX(${out(part(t, -0.2, 0.7))})`
      block.style.transform = "translateY(-50%)"
      words.forEach((el, i) => {
        const p = part(t, (i / words.length) * time - 0.15, 0.3)
        el.style.color = blend(blend(c.bg, c.ink, 0.22), c.ink, p)
      })
      if (by) {
        const p = out(part(t, time + 0.1, 0.5))
        by.style.transform = move((p - 1) * 60 * u, 0)
        by.style.opacity = p
      }
    }
  })

  // ---- Numbers -------------------------------------------------------------

  define("BigCount", 3, (c) => {
    const stage = c.stage()
    const value = figure(c.lines[0])
    // The count can start from a number that means something.
    const from = number(c.host, "data-from", value.value * 0.08)
    const words = c.lines.slice(1).join(" ")
    // The line above, the number and the words below share the height.
    const story = H / W > 1.5
    const first = tall ? H * 0.155 : 84 * u
    const lead = c.title
      ? c.type(
          stage,
          c.title,
          `left:${px(M)};top:${px(first)};white-space:normal;line-height:1.05;`
        )
      : null
    if (lead) c.wrap(lead, W - 2 * M, 116 * u, 88 * u)
    const line = H * (words ? (story ? 0.5 : tall ? 0.62 : 0.74) : story ? 0.56 : 0.82)
    const top = lead ? first + 146 * u : tall ? H * 0.155 : 90 * u
    const room = line - 50 * u - top
    const el = c.type(
      stage,
      value.show(value.value),
      `left:${px(M * 0.9)};top:${px(top + room / 2)};line-height:.86;letter-spacing:.01em;font-variant-numeric:tabular-nums;color:${c.pop}`
    )
    // Text is measured as it is now, so leave room for a longer first number.
    const longest = [value.value, from]
      .map((v) => value.show(v))
      .sort((a, b) => b.length - a.length)[0]
    el.textContent = longest
    c.fit(el, W - 1.9 * M, Math.min((tall ? 520 : 640) * u, room / 0.86))
    const track = c.add(
      stage,
      "div",
      `left:${px(M)};right:${px(M)};top:${px(line)};height:${px(12 * u)};background:${c.rule}`
    )
    const bar = c.add(
      track,
      "div",
      `inset:0;background:${c.ink};transform-origin:left`
    )
    const note = c.type(
      stage,
      words,
      `left:${px(M)};top:${px(line + 44 * u)};white-space:normal;line-height:1.08;`
    )
    // Under a story, apps draw their own buttons and captions.
    const floor = story ? 1248 * u : H - 70 * u
    c.wrap(note, W - 2 * M, floor - line - 44 * u, 104 * u)
    // A percentage fills that much of the line.
    const full = /%/.test(value.text) ? clamp(value.value / 100) : 1
    const begin = /%/.test(value.text)
      ? clamp(from / 100)
      : Math.min(1, Math.abs(from / value.value) || 0)
    return (t) => {
      const p = out(part(t, 0, c.duration * 0.55))
      el.textContent = value.show(mix(from, value.value, p))
      el.style.transform = `translateY(-50%) scale(${mix(0.9, 1, p)})`
      el.style.transformOrigin = "left"
      bar.style.transform = `scaleX(${mix(begin, full, p)})`
      if (lead) {
        const q = out(part(t, -0.25, 0.7))
        lead.style.transform = move((q - 1) * 80 * u, 0)
        lead.style.opacity = mix(0.2, 1, q)
      }
      const k = out(part(t, 0.35, 0.6))
      note.style.transform = move(0, (1 - k) * 40 * u)
      note.style.opacity = k
    }
  })

  define("BarRise", 4, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines.slice(0, 7).map(entry)
    const most = Math.max(...items.map((d) => Math.abs(d.value)), 1e-9)
    const best = items.findIndex((d) => Math.abs(d.value) === most)
    const top = (c.title ? (tall ? 440 : 290) : tall ? 260 : 130) * u
    const bottom = H - (tall ? 300 : 90) * u
    const parts = items.map((d, i) => {
      const color = i === best ? c.accent : blend(c.bg, c.ink, 0.32)
      const text = i === best ? c.pop : c.ink
      if (tall) {
        // Rows read better than thin columns in an upright video.
        const step = (bottom - top) / items.length
        const y = top + i * step
        const label = c.fit(
          c.add(
            stage,
            "div",
            `left:${px(M)};top:${px(y)};white-space:nowrap;line-height:1.2;font-weight:700;color:${c.ink};${c.body}`,
            d.label
          ),
          W - 2 * M - 260 * u,
          48 * u
        )
        const value = c.type(
          stage,
          d.show(d.value),
          `right:${px(M)};top:${px(y - 6 * u)};font-size:${px(66 * u)};color:${text}`
        )
        const bar = c.add(
          stage,
          "div",
          `left:${px(M)};top:${px(y + 74 * u)};height:${px(Math.min(84 * u, step - 110 * u))};width:${px(((W - 2 * M) * Math.abs(d.value)) / most)};background:${color};transform-origin:left`
        )
        return { d, label, value, bar, axis: "X" }
      }
      const step = (W - 2 * M) / items.length
      const wide = Math.min(step * 0.78, 300 * u)
      const x = M + i * step + (step - wide) / 2
      const tallest = bottom - top - 190 * u
      const high = Math.max(4 * u, (tallest * Math.abs(d.value)) / most)
      const base = bottom - 70 * u
      const bar = c.add(
        stage,
        "div",
        `left:${px(x)};top:${px(base - high)};width:${px(wide)};height:${px(high)};background:${color};transform-origin:bottom`
      )
      const value = c.type(
        stage,
        d.show(d.value),
        `left:${px(x + wide / 2)};top:${px(base - high - 96 * u)};color:${text}`
      )
      c.fit(value, step * 0.94, 84 * u)
      const label = c.add(
        stage,
        "div",
        `left:${px(x + wide / 2)};top:${px(base + 22 * u)};white-space:nowrap;font-weight:700;color:${c.ink};${c.body}`,
        d.label
      )
      c.fit(label, step * 0.94, 46 * u)
      return { d, label, value, bar, high, axis: "Y" }
    })
    const line =
      !tall &&
      c.add(
        stage,
        "div",
        `left:${px(M)};right:${px(M)};top:${px(bottom - 70 * u)};height:${px(5 * u)};background:${c.ink}`
      )
    return (t) => {
      heading(t)
      if (line) line.style.transform = `scaleX(${out(part(t, -0.3, 0.8))})`
      parts.forEach(({ d, label, value, bar, high, axis }, i) => {
        const p = out(part(t, i * 0.11 - 0.1, 1.1))
        bar.style.transform = `scale${axis}(${Math.max(0.001, p)})`
        value.textContent = d.show(d.value * p)
        const shift = axis === "Y" ? move(0, high * (1 - p)) : ""
        value.style.transform =
          axis === "Y" ? `translateX(-50%) ${shift}` : "none"
        value.style.opacity = part(t, i * 0.11, 0.2)
        label.style.transform = axis === "Y" ? "translateX(-50%)" : "none"
        label.style.opacity = mix(0.3, 1, p)
      })
    }
  })

  define("LineClimb", 4, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines.slice(0, 12).map(entry)
    const values = items.map((d) => d.value)
    const low = Math.min(0, ...values),
      high = Math.max(...values, low + 1e-9)
    const top = (c.title ? (tall ? 640 : 380) : tall ? 420 : 240) * u
    const bottom = H - (tall ? 480 : 170) * u
    const left = M,
      right = W - M - 90 * u
    const points = items.map((d, i) => [
      mix(left, right, items.length > 1 ? i / (items.length - 1) : 1),
      mix(bottom, top, (d.value - low) / (high - low)),
    ])
    const svg = c.svg(stage)
    for (let i = 0; i <= 3; i++) {
      const y = mix(bottom, top, i / 3)
      c.path(
        svg,
        `M${left} ${y}H${W - M}`,
        `stroke:${i ? c.soft : c.ink};stroke-width:${px((i ? 3 : 5) * u)}`
      )
    }
    const d = curve(points, true)
    const area = c.add(svg, "path", `fill:${blend(c.bg, c.accent, 0.22)}`)
    area.setAttribute(
      "d",
      `${d}L${points.at(-1)[0]} ${bottom}L${points[0][0]} ${bottom}Z`
    )
    const line = c.path(svg, d, `stroke:${c.pop};stroke-width:${px(16 * u)}`)
    const dot = c.circle(
      svg,
      0,
      0,
      26 * u,
      `fill:${c.pop};stroke:${c.bg};stroke-width:${px(8 * u)}`
    )
    // Too many labels would touch, so skip some but keep the last.
    const skip = Math.ceil(items.length / (tall ? 4 : 7))
    items.forEach((item, i) => {
      if ((items.length - 1 - i) % skip) return
      const el = c.add(
        stage,
        "div",
        `left:${px(points[i][0])};top:${px(bottom + 28 * u)};white-space:nowrap;font-weight:700;color:${c.dim};transform:translateX(${i ? "-50%" : "0"});${c.body}`,
        item.label
      )
      c.fit(el, ((right - left) / Math.max(1, items.length - 1)) * skip, 38 * u)
    })
    const value = c.type(
      stage,
      items.at(-1).text,
      `left:0;top:0;font-size:${px((tall ? 120 : 150) * u)};color:${c.pop}`
    )
    const total = line.getTotalLength()
    return (t) => {
      heading(t)
      const p = both(part(t, -0.25, c.duration * 0.62))
      line.style.strokeDashoffset = 1 - p
      const at = line.getPointAtLength(total * p)
      dot.style.transform = move(at.x, at.y)
      // Measured from the shape's own right edge.
      area.style.clipPath = `inset(0 ${px(right - at.x)} 0 0)`
      // Read the value under the dot, between the two nearest points.
      const x = part(at.x, left, right - left) * (items.length - 1)
      const i = Math.min(items.length - 2, Math.floor(x))
      const now = i < 0 ? values[0] : mix(values[i], values[i + 1], x - i)
      value.textContent = items.at(-1).show(p === 1 ? values.at(-1) : now)
      const wide = value.offsetWidth
      value.style.transform = move(
        clamp(at.x - wide / 2, M * 0.8, W - M * 0.8 - wide),
        at.y - value.offsetHeight - 46 * u
      )
    }
  })

  define("DonutShare", 4, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines.slice(0, 5).map(entry)
    const total = items.reduce((sum, d) => sum + Math.abs(d.value), 0) || 1
    const top = (c.title ? (tall ? 420 : 270) : tall ? 240 : 100) * u
    const size = tall ? W - 2.6 * M : H - top - 90 * u
    const cx = tall ? W / 2 : M + size / 2 + 40 * u
    const cy = top + size / 2
    const svg = c.svg(stage)
    const colors = items.map((_, i) =>
      i ? blend(c.bg, c.ink, [0.8, 0.52, 0.34, 0.2][i - 1]) : c.accent
    )
    const r = size * 0.39
    c.circle(
      svg,
      cx,
      cy,
      r,
      `fill:none;stroke:${c.soft};stroke-width:${px(size * 0.2)}`
    )
    let from = 0
    const arcs = items.map((d, i) => {
      const share = Math.abs(d.value) / total
      const el = c.circle(
        svg,
        cx,
        cy,
        r,
        `fill:none;stroke:${colors[i]};stroke-width:${px(size * 0.2)};transform-origin:${px(cx)} ${px(cy)};transform:rotate(${from * 360 - 90}deg)`
      )
      el.setAttribute("pathLength", 1)
      const arc = { el, from, share }
      from += share
      return arc
    })
    const middle = c.type(
      stage,
      items[0].show(items[0].value),
      `left:${px(cx)};top:${px(cy)};color:${c.pop}`
    )
    c.fit(middle, r * 1.16, 190 * u)
    const listTop = tall ? top + size + 70 * u : top
    const room = (tall ? H - 220 * u - listTop : size) / items.length
    const x = tall ? M : cx + size / 2 + 110 * u
    const rows = items.map((d, i) => {
      const row = c.add(
        stage,
        "div",
        `left:${px(x)};right:${px(M)};top:${px(listTop + i * room)};height:${px(room)}`
      )
      const s = Math.min(56 * u, room * 0.46)
      c.add(
        row,
        "div",
        `left:0;top:50%;width:${px(s)};height:${px(s)};background:${colors[i]};transform:translateY(-50%)`
      )
      const label = c.add(
        row,
        "div",
        `left:${px(s + 34 * u)};top:50%;white-space:nowrap;font-weight:700;color:${c.ink};transform:translateY(-50%);${c.body}`,
        d.label
      )
      c.fit(label, (W - x - M) * 0.62 - s, 54 * u)
      c.type(
        row,
        d.show(d.value),
        `right:0;top:50%;font-size:${px(Math.min(76 * u, room * 0.6))};transform:translateY(-50%)`
      )
      return row
    })
    return (t) => {
      heading(t)
      const p = both(part(t, -0.3, 1.9))
      for (const { el, from, share } of arcs)
        el.style.strokeDasharray = `${clamp(p - from, 0, Math.max(0, share - 0.004))} 2`
      middle.textContent = items[0].show(
        items[0].value * part(p, 0, arcs[0].share)
      )
      middle.style.transform = "translate(-50%, -50%)"
      rows.forEach((row, i) => {
        const k = out(part(t, 0.3 + i * 0.16, 0.6))
        row.style.transform = move((1 - k) * 120 * u, 0)
        row.style.opacity = k
      })
    }
  })

  define("DotHundred", 3.5, (c) => {
    const stage = c.stage()
    const value = figure(c.lines[0])
    const many = Math.round(clamp(value.value, 0, 100))
    const size = tall ? W - 2 * M : H - 1.7 * M
    const left = tall ? M : W - M - size
    const top = tall ? H * 0.16 : (H - size) / 2
    const step = size / 10
    const svg = c.svg(stage)
    const dots = Array.from({ length: 100 }, (_, i) => {
      const x = left + ((i % 10) + 0.5) * step
      const y = top + (Math.floor(i / 10) + 0.5) * step
      c.circle(svg, x, y, step * 0.36, `fill:${c.rule}`)
      return i < many
        ? c.circle(
            svg,
            x,
            y,
            step * 0.36,
            `fill:${c.accent};transform-origin:${px(x)} ${px(y)}`
          )
        : null
    })
    const wide = tall ? W - 2 * M : W - size - 3 * M
    const y = tall ? top + size + 80 * u : H * 0.24
    const big = c.type(
      stage,
      value.show(value.value),
      `left:${px(M)};top:${px(y)};line-height:.9;letter-spacing:-.02em;color:${c.pop}`
    )
    c.fit(big, wide, (tall ? 300 : 340) * u)
    const note = c.add(
      stage,
      "div",
      `left:${px(M)};top:${px(y + (tall ? 310 : 370) * u)};line-height:1.22;font-weight:700;color:${c.ink};${c.body}`,
      c.lines.slice(1).join(" ")
    )
    c.wrap(note, wide, 330 * u, 60 * u)
    return (t) => {
      const time = c.duration * 0.5
      dots.forEach((el, i) => {
        if (!el) return
        const p = back(part(t, (i / 100) * time - 0.15, 0.3))
        el.style.transform = `scale(${Math.max(0, p)})`
      })
      const p = part(t, -0.1, (many / 100) * time + 0.2)
      big.textContent = value.show(value.value * p)
      const k = out(part(t, 0.3, 0.6))
      note.style.transform = move((k - 1) * 60 * u, 0)
      note.style.opacity = k
    }
  })

  define("RankBoard", 4, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines
      .slice(0, 6)
      .map(entry)
      .sort((a, b) => b.value - a.value)
    const top = (c.title ? (tall ? 440 : 280) : tall ? 280 : 100) * u
    const bottom = H - (tall ? 320 : 80) * u
    const gap = 14 * u
    const height = Math.min(
      (bottom - top - gap * (items.length - 1)) / items.length,
      200 * u
    )
    const rows = items.map((d, i) => {
      const fill = i ? c.soft : c.accent
      const ink = i ? c.ink : c.onAccent
      const row = c.add(
        stage,
        "div",
        `left:${px(M)};right:${px(M)};top:${px(top + i * (height + gap))};height:${px(height)};background:${fill}`
      )
      const s = Math.min(height * 0.62, 110 * u)
      const put = (text, css, size, wide) =>
        c.fit(
          c.type(
            row,
            text,
            `top:50%;transform:translateY(-50%);color:${ink};${css}`
          ),
          wide,
          size
        )
      put(String(i + 1), `left:${px(36 * u)}`, s, 120 * u)
      put(d.label, `left:${px(170 * u)}`, s * 0.82, (W - 2 * M) * 0.52)
      put(d.text, `right:${px(40 * u)}`, s * 0.82, (W - 2 * M) * 0.24)
      return row
    })
    return (t) => {
      heading(t)
      // Last place arrives first, so the winner is the payoff.
      rows.forEach((row, i) => {
        const at = (rows.length - 1 - i) * 0.22 - 0.2 + (i ? 0 : 0.25)
        const p = out(part(t, at, 0.6))
        const hit = i ? 0 : Math.exp(-Math.max(0, t - at - 0.3) * 6)
        row.style.transform = `${move((1 - p) * -W, 0)} scale(${1 + 0.05 * hit * (p === 1 ? 1 : 0)})`
      })
    }
  })

  define("VersusSplit", 3.5, (c) => {
    const sides = c.lines.slice(0, 2).map((line) => {
      const at = line.indexOf(":")
      return at < 0
        ? [line, ""]
        : [line.slice(0, at).trim(), line.slice(at + 1).trim()]
    })
    if (sides.length < 2) sides.push(["", ""])
    c.paint()
    const panels = sides.map(([label, detail], i) => {
      const fill = i ? c.accent : c.soft
      const ink = i ? c.onAccent : c.ink
      const panel = c.add(
        null,
        "div",
        `${tall ? `left:0;right:0;top:${i * 50}%;height:50%` : `top:0;bottom:0;left:${i * 50}%;width:50%`};background:${fill};overflow:hidden`
      )
      // Leave room for the badge in the middle.
      const x = tall || !i ? 0.85 * M : 1.5 * M
      const wide = tall ? W - 1.7 * M : W / 2 - 2.35 * M
      const big = c.type(
        panel,
        detail || label,
        `left:${px(x)};top:50%;white-space:normal;line-height:.98;color:${ink}`
      )
      const most = (tall ? 190 : 200) * u
      // Short facts stay on one line.
      if (big.textContent.length <= 12) {
        big.style.whiteSpace = "nowrap"
        c.fit(big, wide, most)
      } else c.wrap(big, wide, H * (tall ? 0.24 : 0.5), most, 60 * u)
      const small =
        detail &&
        c.add(
          panel,
          "div",
          `left:${px(x)};top:${px((tall ? 200 : 110) * u)};width:${px(wide)};font-size:${px(52 * u)};font-weight:700;color:${ink};${c.body}`,
          label
        )
      return { panel, big, small }
    })
    c.match(panels.map(({ big }) => big))
    const size = 190 * u
    const badge = c.add(
      null,
      "div",
      `left:${px((W - size) / 2)};top:${px((H - size) / 2)};width:${px(size)};height:${px(size)};border-radius:50%;background:${c.ink}`
    )
    c.type(
      badge,
      c.title || "vs",
      `left:50%;top:48%;font-size:${px(74 * u)};color:${c.bg};transform:translate(-50%, -50%)`
    )
    return (t) => {
      panels.forEach(({ panel, big, small }, i) => {
        const p = out(part(t, i * 0.45 - 0.25, 0.7))
        const away = (1 - p) * (i ? 1 : -1)
        panel.style.transform = tall
          ? move(0, away * H * 0.5)
          : move(away * W * 0.5, 0)
        const k = out(part(t, i * 0.45, 0.7))
        big.style.transform = `translateY(-50%) ${move(0, (1 - k) * 120 * u)} scale(${1 + 0.03 * (t / c.duration)})`
        big.style.transformOrigin = "left"
        if (small) small.style.opacity = k
      })
      const p = back(part(t, 0.85, 0.45))
      badge.style.transform = `rotate(${(1 - p) * -120}deg) scale(${Math.max(0, p)})`
    }
  })

  // ---- Explaining ----------------------------------------------------------

  define("MilestoneLine", 5, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines.slice(0, 6).map((line) => {
      const at = line.indexOf(":")
      return at < 0
        ? ["", line]
        : [line.slice(0, at).trim(), line.slice(at + 1).trim()]
    })
    const svg = c.svg(stage)
    const count = items.length
    const top = (c.title ? 500 : 340) * u
    const spots = items.map((_, i) =>
      tall
        ? [M + 40 * u, mix(top, H - 420 * u, count > 1 ? i / (count - 1) : 0)]
        : [M + ((W - 2 * M) * (i + 0.5)) / count, H * (c.title ? 0.58 : 0.5)]
    )
    const track = tall
      ? `M${spots[0][0]} ${spots[0][1]}V${spots.at(-1)[1]}`
      : `M${M} ${spots[0][1]}H${W - M}`
    c.path(svg, track, `stroke:${c.rule};stroke-width:${px(10 * u)}`)
    const line = c.path(
      svg,
      track,
      `stroke:${c.ink};stroke-width:${px(10 * u)}`
    )
    for (const [x, y] of spots) c.circle(svg, x, y, 16 * u, `fill:${c.rule}`)
    const marks = items.map(([date, text], i) => {
      const [x, y] = spots[i]
      const last = i === count - 1
      const dot = c.circle(
        svg,
        x,
        y,
        (last ? 34 : 24) * u,
        `fill:${last ? c.accent : c.bg};stroke:${c.ink};stroke-width:${px(10 * u)};transform-origin:${px(x)} ${px(y)}`
      )
      // Neighbours sit on opposite sides of the line, so each has more room.
      const above = !tall && i % 2 === 0
      const wide = tall
        ? W - x - 90 * u - M
        : Math.min(((W - 2 * M) / count) * 1.5, 520 * u)
      const box = c.add(
        stage,
        "div",
        tall
          ? `left:${px(x + 90 * u)};top:${px(y - 52 * u)};width:${px(wide)}`
          : `left:${px(clamp(x - wide / 2, M * 0.6, W - M * 0.6 - wide))};width:${px(wide)};text-align:center;${above ? `bottom:${px(H - y + 64 * u)}` : `top:${px(y + 64 * u)}`}`
      )
      box.className = "flow"
      box.style.position = "absolute"
      if (date)
        c.type(
          box,
          date,
          `font-size:${px((count > 4 ? 84 : 116) * u)};color:${last ? c.pop : c.ink}`
        )
      c.add(
        box,
        "div",
        `margin-top:${px(12 * u)};font-size:${px((count > 4 ? 42 : 48) * u)};line-height:1.2;font-weight:700;color:${c.dim};${c.body}`,
        text
      )
      return { dot, box, above }
    })
    const time = c.duration * 0.62
    return (t) => {
      heading(t)
      const p = both(part(t, -0.3, time + 0.3))
      line.style.strokeDashoffset = 1 - p
      marks.forEach(({ dot, box, above }, i) => {
        const place = tall
          ? count > 1
            ? i / (count - 1)
            : 0
          : (i + 0.5) / count
        // When the line gets there, found from the same easing.
        const reach =
          place < 0.5
            ? Math.cbrt(place / 4)
            : 1 - Math.cbrt((1 - place) * 2) / 2
        const at = reach * (time + 0.3) - 0.35
        const k = back(part(t, at, 0.4))
        dot.style.transform = `scale(${Math.max(0, k)})`
        const s = out(part(t, at + 0.05, 0.5))
        box.style.transform = tall
          ? move((1 - s) * 80 * u, 0)
          : move(0, (1 - s) * (above ? 50 : -50) * u)
        box.style.opacity = s
      })
    }
  })

  define("StepPath", 5, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines.slice(0, 5)
    const count = items.length
    const r = (tall ? 88 : 96) * u
    const top = (c.title ? (tall ? 560 : 430) : tall ? 380 : 330) * u
    const spots = items.map((_, i) =>
      tall
        ? [
            i % 2 ? W * 0.4 : M + r,
            mix(top, H - 420 * u, count > 1 ? i / (count - 1) : 0),
          ]
        : [
            M + ((W - 2 * M) * (i + 0.5)) / count,
            i % 2 ? H * 0.68 : top + 20 * u,
          ]
    )
    const svg = c.svg(stage)
    const d = curve(spots)
    c.path(svg, d, `stroke:${c.rule};stroke-width:${px(12 * u)}`)
    const line = c.path(svg, d, `stroke:${c.pop};stroke-width:${px(12 * u)}`)
    const total = line.getTotalLength()
    // How far along the path each step sits.
    const lengths = spots.map((_, i) => {
      if (!i) return 0
      line.setAttribute("d", curve(spots.slice(0, i + 1)))
      return line.getTotalLength() / total
    })
    line.setAttribute("d", d)
    const steps = items.map((text, i) => {
      const [x, y] = spots[i]
      const disc = (fill, ink) => {
        const el = c.add(
          stage,
          "div",
          `left:${px(x - r)};top:${px(y - r)};width:${px(2 * r)};height:${px(2 * r)};border-radius:50%;background:${fill}`
        )
        c.type(
          el,
          String(i + 1),
          `left:50%;top:50%;font-size:${px(r * 1.05)};color:${ink};transform:translate(-50%, -52%)`
        )
        return el
      }
      disc(blend(c.bg, c.ink, 0.16), c.ink)
      const on = disc(c.accent, c.onAccent)
      const wide = tall
        ? W - x - r - 50 * u - M * 0.6
        : (W - 2 * M) / count - 30 * u
      const label = c.add(
        stage,
        "div",
        tall
          ? `left:${px(x + r + 44 * u)};top:${px(y)};line-height:1.15;font-weight:700;color:${c.ink};${c.body}`
          : `left:${px(x - wide / 2)};top:${px(y + r + 26 * u)};text-align:center;line-height:1.15;font-weight:700;color:${c.ink};${c.body}`,
        text
      )
      c.wrap(label, wide, 150 * u, 50 * u)
      return { on, label }
    })
    const time = c.duration * 0.66
    return (t) => {
      heading(t)
      // Stop at each step for a moment on the way.
      const x = part(t, 0.15, time) * Math.max(1, count - 1)
      const i = Math.min(count - 1, Math.floor(x))
      const from = lengths[i],
        to = lengths[Math.min(count - 1, i + 1)]
      line.style.strokeDashoffset =
        1 - mix(from, to, both(clamp((x - i) * 1.25)))
      steps.forEach(({ on, label }, n) => {
        const at = n
          ? 0.15 + ((n - 0.32) / Math.max(1, count - 1)) * time
          : -0.2
        const p = back(part(t, at, 0.4))
        on.style.transform = `scale(${Math.max(0, p)})`
        const k = out(part(t, at, 0.5))
        label.style.opacity = mix(0.28, 1, k)
        label.style.transform = `${tall ? "translateY(-50%) " : ""}${move(0, (1 - k) * 18 * u)}`
      })
    }
  })

  define("HubSpokes", 4, (c) => {
    const stage = c.stage()
    const [hub, ...rest] = c.lines
    const items = rest.slice(0, 8)
    const cx = W / 2,
      cy = H / 2
    const rx = tall ? W * 0.31 : W * 0.35
    const ry = tall ? H * 0.29 : H * 0.35
    const svg = c.svg(stage)
    const spokes = items.map((text, i) => {
      const angle =
        (i / items.length) * Math.PI * 2 -
        Math.PI / 2 +
        (items.length % 2 ? 0 : Math.PI / items.length)
      const x = cx + Math.cos(angle) * rx,
        y = cy + Math.sin(angle) * ry
      const line = c.path(
        svg,
        `M${cx} ${cy}L${x} ${y}`,
        `stroke:${blend(c.bg, c.ink, 0.45)};stroke-width:${px(7 * u)}`
      )
      const dot = c.circle(svg, 0, 0, 15 * u, `fill:${c.pop}`)
      const box = c.add(
        stage,
        "div",
        `left:${px(x)};top:${px(y)};white-space:nowrap;padding:.5em .8em;line-height:1.1;font-weight:700;background:${c.ink};color:${c.bg};${c.body}`,
        text
      )
      c.fit(box, tall ? W * 0.42 : W * 0.24, 50 * u)
      return { line, dot, box, x, y }
    })
    const size = (tall ? 300 : 340) * u
    const core = c.add(
      stage,
      "div",
      `left:${px(cx - size / 2)};top:${px(cy - size / 2)};width:${px(size)};height:${px(size)};border-radius:50%;background:${c.accent}`
    )
    const name = c.type(
      core,
      hub,
      `left:50%;top:50%;color:${c.onAccent};transform:translate(-50%, -50%)`
    )
    c.fit(name, size * 0.78, 110 * u)
    return (t) => {
      const beat = Math.sin(Math.max(0, t - 1.2) * 3.2) * 0.015
      core.style.transform = `scale(${mix(0.5, 1, back(part(t, -0.2, 0.6))) + beat})`
      spokes.forEach(({ line, dot, box, x, y }, i) => {
        const at = 0.25 + i * 0.13
        line.style.strokeDashoffset = 1 - out(part(t, at, 0.5))
        const p = back(part(t, at + 0.2, 0.45))
        box.style.transform = `translate(-50%, -50%) scale(${Math.max(0, p)})`
        // Something travels out along every line once it is connected.
        const run = (((t - at - 0.8) / 1.3) % 1) * 1
        const on = t > at + 0.8
        dot.style.opacity = on ? 1 : 0
        if (on) {
          const k = both(run)
          dot.style.transform = move(mix(cx, x, k), mix(cy, y, k))
        }
      })
    }
  })

  define("LayerLift", 4, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines.slice(0, 5)
    const count = items.length
    const half = (tall ? 255 : 330) * u
    const flat = half * 0.5
    const cx = tall ? M + half - 20 * u : M + half + 90 * u
    const top = (c.title ? (tall ? 560 : 300) : tall ? 420 : 150) * u
    const bottom = H - (tall ? 420 : 120) * u
    const gap =
      count > 1
        ? Math.min(
            (bottom - top - 2 * flat) / (count - 1),
            (tall ? 260 : 240) * u
          )
        : 0
    const first = (top + bottom) / 2 - (gap * (count - 1)) / 2
    const svg = c.svg(stage)
    const thick = 34 * u
    const layers = items.map((_, i) => {
      const color = i ? blend(c.bg, c.ink, 0.78 - (0.5 * i) / count) : c.accent
      const g = c.add(svg, "g")
      const shape = (points, fill) => {
        const el = c.add(g, "polygon", `fill:${fill}`)
        el.setAttribute("points", points.map((p) => p.join()).join(" "))
      }
      shape(
        [
          [-half, 0],
          [0, flat],
          [0, flat + thick],
          [-half, thick],
        ],
        blend(color, "#000000", 0.28)
      )
      shape(
        [
          [half, 0],
          [0, flat],
          [0, flat + thick],
          [half, thick],
        ],
        blend(color, "#000000", 0.46)
      )
      shape(
        [
          [-half, 0],
          [0, -flat],
          [half, 0],
          [0, flat],
        ],
        color
      )
      return g
    })
    // Draw from the bottom up, so upper layers cover lower ones.
    for (const g of [...layers].reverse()) svg.append(g)
    const labels = items.map((text, i) => {
      const y = first + i * gap
      const x = cx + half + (tall ? 74 : 130) * u
      const line = c.path(
        svg,
        `M${cx + half + 14 * u} ${y}H${x - 14 * u}`,
        `stroke:${c.ink};stroke-width:${px(5 * u)}`
      )
      const el = c.type(
        stage,
        text,
        `left:${px(x)};top:${px(y)};white-space:normal;color:${i ? c.ink : c.pop}`
      )
      c.wrap(
        el,
        W - x - M * 0.5,
        Math.max(80 * u, gap * 0.9),
        (tall ? 74 : 92) * u,
        34 * u
      )
      return { line, el }
    })
    return (t) => {
      heading(t)
      const lift = both(part(t, 0.3, 1.2))
      const enter = out(part(t, -0.2, 0.7))
      layers.forEach((g, i) => {
        const near = (top + bottom) / 2 + (i - (count - 1) / 2) * thick
        const y =
          mix(near, first + i * gap, lift) +
          Math.sin(t * 1.3 + i) * 4 * u * lift
        g.style.transform = move(cx, y + (1 - enter) * 160 * u)
      })
      labels.forEach(({ line, el }, i) => {
        const p = out(part(t, 1 + i * 0.16, 0.5))
        line.style.strokeDashoffset = 1 - p
        el.style.transform = `translateY(-50%) ${move((1 - p) * 70 * u, 0)}`
        el.style.opacity = p
      })
    }
  })

  define("CardDeal", 4.5, (c) => {
    c.paint()
    const items = c.lines.slice(0, 6)
    const w = tall ? W - 2.2 * M : W * 0.66
    const h = tall ? H * 0.52 : H * 0.7
    const tilts = [-4, 3, -2.5, 4.5, -3.5, 2]
    const cards = items.map((text, i) => {
      const last = i === items.length - 1
      const fill = last ? c.accent : i % 2 ? c.ink : blend(c.bg, "#ffffff", 0.7)
      const ink = inkOn(fill)
      const card = c.add(
        null,
        "div",
        `left:${px((W - w) / 2)};top:${px((H - h) / 2)};width:${px(w)};height:${px(h)};background:${fill};border-radius:${px(26 * u)};box-shadow:0 ${px(24 * u)} ${px(70 * u)} rgba(0,0,0,.24)`
      )
      c.add(
        card,
        "div",
        `left:${px(64 * u)};top:${px(54 * u)};font-size:${px(44 * u)};font-weight:700;color:${ink};${c.mono}`,
        `${i + 1}/${items.length}`
      )
      const el = c.type(
        card,
        text,
        `left:${px(64 * u)};bottom:${px(60 * u)};white-space:normal;line-height:1;color:${ink}`
      )
      c.wrap(el, w - 128 * u, h * 0.66, (tall ? 150 : 170) * u, 54 * u)
      return card
    })
    const each = (c.duration * 0.78) / items.length
    return (t) =>
      cards.forEach((card, i) => {
        const p = out(part(t, i * each - (i ? 0 : 0.3), 0.55))
        const from = i % 2 ? 1 : -1
        // Cards under the new one get knocked a little.
        let push = 0
        for (let n = i + 1; n < cards.length; n++)
          push += out(part(t, n * each + 0.1, 0.4))
        const side = tilts[i]
        card.style.visibility = p > 0 ? "" : "hidden"
        card.style.transform = `${move((1 - p) * from * W * 0.5 + side * 5 * push * u, (1 - p) * H * 1.05 - push * 12 * u)} rotate(${side * (0.45 + 0.35 * push) + (1 - p) * from * 24}deg)`
      })
  })

  // ---- Screens -------------------------------------------------------------

  // A plain drawing of an app, for when there is no screenshot yet.
  function sketch(c, parent, w, h, k = Math.min(w, h)) {
    const bar = (x, y, bw, bh, fill, radius = 0.02) =>
      c.add(
        parent,
        "div",
        `left:${px(x * w)};top:${px(y)};width:${px(bw * w)};height:${px(bh)};background:${fill};border-radius:${px(radius * w)}`
      )
    const paper = "#fbfbfa"
    const line = blend(paper, inkOn(paper), 0.16)
    c.add(parent, "div", `inset:0;background:${paper}`)
    let y = k * 0.16
    bar(0.07, y, 0.5, k * 0.07, blend(paper, inkOn(paper), 0.7))
    y += k * 0.13
    bar(0.07, y, 0.86, Math.min(h * 0.32, k * 0.6), c.accent, 0.03)
    y += Math.min(h * 0.32, k * 0.6) + k * 0.07
    for (let i = 0; y < h * 1.2 && i < 9; i++, y += k * 0.19) {
      bar(0.07, y, (0.13 * k) / w, k * 0.13, line, 0.02)
      bar(
        0.07 + (0.18 * k) / w,
        y + k * 0.015,
        i % 2 ? 0.34 : 0.46,
        k * 0.036,
        blend(paper, inkOn(paper), 0.5)
      )
      bar(
        0.07 + (0.18 * k) / w,
        y + k * 0.075,
        i % 2 ? 0.52 : 0.4,
        k * 0.03,
        line
      )
    }
  }

  define("PhoneTilt", 4, (c) => {
    const stage = c.stage()
    const { pictures, words } = c.split()
    const h = tall ? H * 0.56 : H * 0.88
    const w = h * 0.485
    const x = tall ? (W - w) / 2 : W - M - w - W * 0.06
    const y = tall ? H * 0.37 : (H - h) / 2
    c.add(
      stage,
      "div",
      `left:${px(x + w / 2 - h * 0.44)};top:${px(y + h / 2 - h * 0.44)};width:${px(h * 0.88)};height:${px(h * 0.88)};border-radius:50%;background:${c.accent}`
    )
    const phone = c.add(
      stage,
      "div",
      `left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)};border-radius:${px(w * 0.15)};background:#0c0c10;box-shadow:0 ${px(40 * u)} ${px(90 * u)} rgba(0,0,0,.36), inset 0 0 0 ${px(3 * u)} #4a4a55`
    )
    const edge = w * 0.035
    const screen = c.add(
      phone,
      "div",
      `inset:${px(edge)};border-radius:${px(w * 0.118)};overflow:hidden;background:#fff`
    )
    if (pictures[0])
      c.image(
        screen,
        pictures[0],
        "inset:0;width:100%;height:100%;object-position:top"
      )
    else sketch(c, screen, w - 2 * edge, h - 2 * edge)
    c.add(
      phone,
      "div",
      `left:35%;top:${px(edge + w * 0.035)};width:30%;height:${px(w * 0.075)};border-radius:${px(w * 0.05)};background:#0c0c10`
    )
    const wide = tall ? W - 2 * M : x - M - h * 0.24
    const title = c.type(
      stage,
      "",
      `left:${px(M)};${tall ? `top:${px(210 * u)}` : "top:50%"};white-space:normal;line-height:1`
    )
    const moving = c.words(title, words[0] || "")
    c.wrap(
      title,
      wide,
      tall ? 330 * u : H * 0.5,
      (tall ? 140 : 160) * u,
      54 * u
    )
    const note =
      words[1] &&
      c.add(
        stage,
        "div",
        `left:${px(M)};${tall ? `top:${px(H * 0.31)}` : `bottom:${px(110 * u)}`};width:${px(wide)};font-size:${px(44 * u)};line-height:1.25;font-weight:700;color:${c.dim};${c.body}`,
        words[1]
      )
    return (t) => {
      const p = out(part(t, -0.25, 1.2))
      const slow = t / c.duration
      phone.style.transform = `perspective(${px(2200 * u)}) translateY(${px((1 - p) * H * 0.7)}) rotateY(${mix(-46, -16 + 12 * slow, p)}deg) rotateX(${mix(24, 6 - 4 * slow, p)}deg) rotate(${mix(10, 3, p)}deg)`
      if (!tall) title.style.transform = "translateY(-50%)"
      moving.forEach((el, i) => {
        el.style.transform = `translateY(${(1 - out(part(t, i * 0.07 - 0.15, 0.7))) * 115}%)`
      })
      if (note) note.style.opacity = out(part(t, 0.8, 0.6))
    }
  })

  define("BrowserScroll", 4.5, (c) => {
    const stage = c.stage()
    const { pictures, words } = c.split()
    // An address has a dot and no spaces. The other line is the headline.
    const address = words.find((w) => /^\S+\.\S+$/.test(w)) || ""
    const headline = words.find((w) => w !== address) || ""
    const w = tall ? W - 1.2 * M : W * 0.74
    const x = (W - w) / 2
    const top = headline ? (tall ? 520 : 260) * u : (tall ? 340 : 110) * u
    const h = tall ? H * 0.52 : H - top + 60 * u
    const bar = 84 * u
    const frame = c.add(
      stage,
      "div",
      `left:${px(x)};top:${px(top)};width:${px(w)};height:${px(h)};border-radius:${px(22 * u)};overflow:hidden;background:${blend(c.bg, "#ffffff", 0.75)};box-shadow:0 ${px(36 * u)} ${px(100 * u)} rgba(0,0,0,.3)`
    )
    const view = c.add(
      frame,
      "div",
      `left:0;right:0;top:${px(bar)};bottom:0;overflow:hidden`
    )
    let page
    if (pictures[0])
      page = c.image(view, pictures[0], "left:0;top:0;width:100%;height:auto")
    else {
      page = c.add(
        view,
        "div",
        `left:0;top:0;width:100%;height:${px(h * 1.7)};overflow:hidden`
      )
      sketch(c, page, w, h * 1.7, Math.min(w, h) * 0.75)
    }
    const top_ = c.add(
      frame,
      "div",
      `left:0;right:0;top:0;height:${px(bar)};background:${blend(c.bg, c.ink, 0.14)}`
    )
    for (let i = 0; i < 3; i++)
      c.add(
        top_,
        "div",
        `left:${px((30 + i * 40) * u)};top:50%;width:${px(24 * u)};height:${px(24 * u)};border-radius:50%;background:${blend(c.bg, c.ink, 0.42)};transform:translateY(-50%)`
      )
    c.add(
      top_,
      "div",
      `left:${px(170 * u)};right:${px(60 * u)};top:50%;height:${px(54 * u)};padding:0 ${px(28 * u)};line-height:${px(52 * u)};border-radius:${px(27 * u)};overflow:hidden;white-space:nowrap;font-size:${px(32 * u)};background:${c.bg};color:${c.ink};transform:translateY(-50%);${c.body}`,
      address
    )
    const title =
      headline &&
      c.fit(
        c.type(
          stage,
          headline,
          `left:50%;top:${px((tall ? 330 : 88) * u)};transform-origin:50% 50%`
        ),
        W - 2 * M,
        112 * u
      )
    return (t) => {
      const p = out(part(t, -0.3, 1))
      frame.style.transform = `perspective(${px(2400 * u)}) ${move(0, (1 - p) * H * 0.6)} rotateX(${(1 - p) * 34}deg)`
      const room = Math.max(0, page.offsetHeight - (h - bar))
      const visible = tall ? 0 : 60 * u
      page.style.transform = move(
        0,
        -Math.min(room + visible, h * 1.6) *
          both(part(t, 1.1, c.duration * 0.52))
      )
      if (title) {
        const k = out(part(t, -0.1, 0.7))
        title.style.transform = `translateX(-50%) ${move(0, (1 - k) * -50 * u)}`
        title.style.opacity = mix(0.2, 1, k)
      }
    }
  })

  define("TerminalRun", 4.5, (c) => {
    const stage = c.stage()
    const items = c.lines.slice(0, 9)
    const w = W - 1.6 * M
    const h = tall ? H * 0.46 : H - 1.7 * M
    const dark = light(c.bg) > 0.18 ? "#14141a" : blend(c.bg, "#ffffff", 0.07)
    const frame = c.add(
      stage,
      "div",
      `left:${px((W - w) / 2)};top:${px((H - h) / 2)};width:${px(w)};height:${px(h)};border-radius:${px(24 * u)};background:${dark};box-shadow:0 ${px(36 * u)} ${px(100 * u)} rgba(0,0,0,.32)`
    )
    for (let i = 0; i < 3; i++)
      c.add(
        frame,
        "div",
        `left:${px((38 + i * 42) * u)};top:${px(36 * u)};width:${px(24 * u)};height:${px(24 * u)};border-radius:50%;background:${blend(dark, "#ffffff", 0.28)}`
      )
    const text = c.add(
      frame,
      "div",
      `left:${px(56 * u)};top:${px(110 * u)};text-wrap:wrap;line-height:1.5;color:#f4f4f6;${c.mono}`
    )
    text.className = "flow"
    text.style.position = "absolute"
    const bright = contrast(c.accent, dark) >= 3 ? c.accent : "#ffffff"
    const rows = items.map((line) => {
      const typed = /^[$>]\s/.test(line)
      const row = c.add(text, "div", "overflow-wrap:anywhere")
      if (typed) {
        const sign = c.add(
          row,
          "span",
          `color:${bright};font-weight:700`,
          line[0]
        )
        sign.style.marginRight = ".6em"
      }
      const body = c.add(
        row,
        "span",
        `display:inline;${typed ? "font-weight:700" : `color:${/^(✓|done|ready|ok)/i.test(line) ? bright : "#b9b9c4"}`}`,
        typed ? line.slice(2) : line
      )
      return { row, body, typed, full: body.textContent }
    })
    c.wrap(text, w - 112 * u, h - 160 * u, 80 * u, 32 * u)
    // Typing takes time by its length. Output arrives in one go.
    let at = -0.12
    for (const row of rows) {
      row.at = at
      row.length = row.typed ? Math.max(0.35, row.full.length * 0.045) : 0
      at += row.length + (row.typed ? 0.28 : 0.2)
    }
    const speed = Math.max(1, at / (c.duration * 0.8))
    return (t) => {
      const p = out(part(t, -0.3, 0.7))
      frame.style.transform = `${move(0, (1 - p) * 120 * u)} scale(${mix(0.94, 1, p)})`
      const now = t * speed
      const active = rows.findLastIndex((row) => now >= row.at)
      rows.forEach(({ row, body, typed, full, at, length }, i) => {
        row.style.visibility = now >= at ? "" : "hidden"
        if (!typed) return
        const n = Math.round(full.length * part(now, at, length))
        const caret =
          i === active || (i === rows.length - 1 && n === full.length)
        body.textContent =
          full.slice(0, n) + (caret && Math.floor(t * 3) % 2 === 0 ? "▌" : "")
      })
    }
  })

  define("ChatThread", 5, (c) => {
    const stage = c.stage()
    const heading = c.heading(stage)
    const items = c.lines.slice(0, 6)
    const wide = tall ? W - 1.5 * M : W * 0.72
    const left = (W - wide) / 2
    const top = (c.title ? (tall ? 440 : 250) : tall ? 330 : 80) * u
    const room = H - top - (tall ? 380 : 60) * u
    const box = c.add(
      stage,
      "div",
      `left:${px(left)};top:${px(top + room / 2)};width:${px(wide)};transform:translateY(-50%)`
    )
    box.className = "flow"
    box.style.position = "absolute"
    const bubbles = items.map((line) => {
      const mine = /^>\s*/.test(line)
      const fill = mine ? c.accent : c.soft
      const row = c.add(
        box,
        "div",
        `display:flex;justify-content:${mine ? "flex-end" : "flex-start"};padding-bottom:.42em`
      )
      const el = c.add(
        row,
        "div",
        `max-width:82%;padding:.55em .85em;line-height:1.24;border-radius:.9em;border-bottom-${mine ? "right" : "left"}-radius:.2em;font-weight:700;background:${fill};color:${mine ? c.onAccent : c.ink};transform-origin:${mine ? "100%" : "0"} 100%;${c.body}`,
        line.replace(/^>\s*/, "")
      )
      return el
    })
    c.wrap(box, wide, room, 84 * u, 34 * u)
    const each = (c.duration * 0.72) / items.length
    return (t) => {
      heading(t)
      bubbles.forEach((el, i) => {
        const at = i * each - (i ? 0 : 0.2)
        const p = back(part(t, at, 0.4))
        el.style.transform = `scale(${Math.max(0, p)})`
        el.style.opacity = part(t, at, 0.12)
      })
    }
  })

  define("SearchType", 4, (c) => {
    const stage = c.stage()
    const [query, ...rest] = c.lines
    const items = rest.slice(0, 4)
    const w = tall ? W - 1.4 * M : W * 0.74
    const x = (W - w) / 2
    const h = 170 * u
    const row = 118 * u
    const y = (H - h - items.length * row) / 2 - (items.length ? 10 * u : 0)
    const paper = blend(c.bg, "#ffffff", light(c.bg) > 0.18 ? 0.85 : 0.1)
    const ink = inkOn(paper)
    const list = c.add(
      stage,
      "div",
      `left:${px(x)};top:${px(y + h * 0.5)};width:${px(w)};height:${px(h * 0.5 + items.length * row + 30 * u)};border-radius:0 0 ${px(40 * u)} ${px(40 * u)};background:${paper};overflow:hidden;transform-origin:top`
    )
    const pick = c.add(
      list,
      "div",
      `left:0;right:0;top:${px(h * 0.5)};height:${px(row)};background:${c.accent}`
    )
    const rows = items.map((text, i) => {
      const el = c.add(
        list,
        "div",
        `left:${px(150 * u)};top:${px(h * 0.5 + (i + 0.5) * row)};white-space:nowrap;font-weight:700;color:${ink};${c.body}`,
        text
      )
      return c.fit(el, w - 230 * u, 52 * u)
    })
    const bar = c.add(
      stage,
      "div",
      `left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)};border-radius:${px(h / 2)};background:${paper};box-shadow:0 ${px(20 * u)} ${px(60 * u)} rgba(0,0,0,.2), inset 0 0 0 ${px(7 * u)} ${c.pop}`
    )
    const svg = c.add(
      bar,
      "svg",
      `left:${px(58 * u)};top:50%;width:${px(66 * u)};height:${px(66 * u)};transform:translateY(-50%)`
    )
    svg.setAttribute("viewBox", "0 0 24 24")
    c.circle(svg, 10, 10, 7, `fill:none;stroke:${ink};stroke-width:3`)
    c.path(svg, "M15.4 15.4L22 22", `stroke:${ink};stroke-width:3`)
    const text = c.add(
      bar,
      "div",
      `left:${px(156 * u)};top:50%;white-space:pre;line-height:1.2;font-weight:700;color:${ink};${c.body}`,
      query
    )
    c.fit(text, w - 270 * u, 74 * u)
    const caret = c.add(
      bar,
      "div",
      `left:${px(156 * u)};top:50%;width:${px(6 * u)};height:${px(80 * u)};background:${c.pop}`
    )
    const time = Math.min(1.6, query.length * 0.07)
    return (t) => {
      const p = out(part(t, -0.3, 0.7))
      bar.style.transform = `scaleX(${mix(0.6, 1, p)})`
      const n = Math.max(1, Math.round(query.length * part(t, 0, time)))
      text.textContent = query.slice(0, n)
      text.style.transform = "translateY(-50%)"
      caret.style.transform = `translateY(-50%) ${move(text.offsetWidth + 8 * u, 0)}`
      caret.style.opacity = t < time || Math.floor(t * 2.4) % 2 === 0 ? 1 : 0
      const drop = items.length ? out(part(t, time * 0.55, 0.6)) : 0
      list.style.clipPath = `inset(0 0 ${(1 - drop) * 100}% 0)`
      const chosen = out(part(t, time + 0.75, 0.3))
      pick.style.transform = `scaleX(${chosen})`
      pick.style.transformOrigin = "left"
      rows.forEach((el, i) => {
        const k = out(part(t, time * 0.55 + 0.1 + i * 0.08, 0.5))
        el.style.transform = `translateY(-50%) ${move((1 - k) * 60 * u, 0)}`
        el.style.color = i ? ink : blend(ink, c.onAccent, chosen)
      })
    }
  })

  define("PictureWall", 4, (c) => {
    c.paint()
    const { pictures, words } = c.split()
    const count = tall ? 3 : 5
    const gap = 26 * u
    const w = (W * 1.24 - gap * (count - 1)) / count
    const h = w * (tall ? 1.25 : 1.15)
    const each = Math.ceil((H * 1.5) / (h + gap)) + 1
    const tilt = c.add(
      null,
      "div",
      `left:${px(-0.12 * W)};top:0;width:${px(W * 1.24)};height:${px(H)};transform:rotate(-7deg)`
    )
    const tones = [
      c.accent,
      blend(c.bg, c.ink, 0.7),
      blend(c.bg, c.accent, 0.45),
      blend(c.bg, c.ink, 0.2),
    ]
    const columns = Array.from({ length: count }, (_, i) => {
      const column = c.add(
        tilt,
        "div",
        `left:${px(i * (w + gap))};top:${px(-0.25 * H)};width:${px(w)}`
      )
      for (let n = 0; n < each; n++) {
        const css = `left:0;top:${px(n * (h + gap))};width:${px(w)};height:${px(h)};border-radius:${px(16 * u)};`
        const at = i * 3 + n * 2 + (i % 2)
        if (pictures.length)
          c.image(column, pictures[at % pictures.length], css)
        else {
          const tone = tones[at % tones.length]
          const tile = c.add(
            column,
            "div",
            css + `background:${tone};overflow:hidden`
          )
          const mark = blend(tone, inkOn(tone), 0.2)
          c.add(
            tile,
            "div",
            at % 3
              ? `left:20%;top:26%;width:110%;height:110%;border-radius:50%;background:${mark}`
              : `left:-10%;top:55%;width:120%;height:80%;background:${mark};transform:rotate(-18deg)`
          )
        }
      }
      return column
    })
    const title =
      words[0] &&
      c.type(
        null,
        words[0],
        `left:50%;top:50%;padding:.2em .36em .24em;background:${c.ink};color:${c.bg}`
      )
    if (title) c.fit(title, W - 1.4 * M, 230 * u)
    return (t) => {
      columns.forEach((el, i) => {
        const side = i % 2 ? 1 : -1
        const p = out(part(t, i * 0.06 - 0.25, 1))
        el.style.transform = move(
          0,
          side * ((t / c.duration - 0.5) * 260 * u) + side * (1 - p) * H * 0.7
        )
      })
      if (!title) return
      const p = out(part(t, 0.1, 0.6))
      title.style.transform = "translate(-50%, -50%)"
      title.style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`
    }
  })

  // ---- Added in the second set ----------------------------------------------

  // The words are a window: a picture, or moving colour, shows through them.
  define("TextWindow", 3.5, (c) => {
    c.paint()
    const { pictures, words } = c.split()
    const [word = "", note = ""] = words
    const fill = pictures[0]
      ? `url("${encodeURI(pictures[0]).replaceAll('"', "%22")}") center/cover`
      : `radial-gradient(60% 90% at 15% 20%, ${blend(c.accent, "#ffffff", 0.35)}, transparent), radial-gradient(70% 90% at 85% 75%, ${blend(c.accent, c.ink, 0.55)}, transparent), linear-gradient(${c.accent}, ${c.accent})`
    if (pictures[0]) {
      const image = new Image()
      image.src = pictures[0]
      waiting.push(image.decode().catch(() => {}))
    }
    const text = c.type(
      null,
      word,
      `left:50%;top:${note ? 45 : 50}%;padding:.12em .1em;line-height:.9;letter-spacing:-.05em;background:${fill};-webkit-background-clip:text;background-clip:text;color:transparent`
    )
    c.fit(text, W - 0.8 * M, (tall ? 560 : 720) * u, H * 0.8)
    const line =
      note &&
      c.fit(
        c.type(null, note, `left:50%;top:${tall ? 68 : 84}%;letter-spacing:-.02em`),
        W - 2 * M,
        70 * u
      )
    return (t) => {
      // Start inside a letter and pull back until the word is whole.
      const p = both(part(t, -0.35, 1.7))
      const size = Math.exp(mix(Math.log(16), 0, p))
      text.style.transform = `translate(-50%, -50%) scale(${size * (1 + 0.03 * clamp(t / c.duration))})`
      text.style.backgroundPosition = pictures[0]
        ? `${mix(35, 65, t / c.duration)}% 50%`
        : `${mix(0, 40, t / c.duration)}% 0, 0 0, 0 0`
      if (line) {
        const k = out(part(t, 1.35, 0.6))
        line.style.transform = `translate(-50%, ${px((1 - k) * 60 * u)})`
        line.style.opacity = k
      }
    }
  })

  // A highlighter runs over the words between *stars*.
  define("MarkerLine", 4, (c) => {
    const stage = c.stage()
    let text = c.lines.join(" ")
    if (!/\*[^*]+\*/.test(text)) {
      const last = c.lines.at(-1) || ""
      text = [...c.lines.slice(0, -1), `*${last}*`].join(" ")
    }
    const box = c.type(
      stage,
      "",
      `left:${px(M)};top:50%;white-space:normal;line-height:1.16;letter-spacing:-.04em`
    )
    const words = []
    const marks = []
    text
      .split(/(\*[^*]+\*)/)
      .filter((piece) => piece.trim())
      .forEach((piece) => {
        const marked = piece.startsWith("*")
        const list = piece.replaceAll("*", "").trim().split(/\s+/)
        for (const word of list) {
          const el = c.add(box, "span", "position:relative;margin-right:.24em")
          if (marked) {
            const bar = c.add(
              el,
              "div",
              `left:-.14em;right:-.14em;top:.1em;bottom:.02em;background:${c.accent};transform-origin:left`
            )
            marks.push(bar)
          }
          words.push(c.add(el, "span", `position:relative;${marked ? `color:${c.ink}` : ""}`, word))
          if (marked) words.at(-1).marked = true
        }
      })
    c.wrap(box, W - 2 * M, H * (tall ? 0.6 : 0.72), (tall ? 170 : 200) * u, 60 * u)
    const from = Math.min(1.2, 0.3 + words.length * 0.05)
    const each = Math.min(0.32, 1.3 / Math.max(1, marks.length))
    return (t) => {
      box.style.transform = "translateY(-50%)"
      let n = 0
      words.forEach((el, i) => {
        const p = out(part(t, i * 0.05 - 0.2, 0.6))
        el.style.transform = move(0, (1 - p) * 60 * u)
        el.style.opacity = p
        if (el.marked) {
          const k = part(t, from + n++ * each, each)
          el.style.color = blend(c.ink, c.onAccent, clamp(k * 2 - 0.4))
        }
      })
      marks.forEach((el, i) => {
        // One stroke that passes from word to word without stopping.
        el.style.transform = `scaleX(${part(t, from + i * each, each)}) skewX(-4deg)`
      })
    }
  })

  define("GlitchTitle", 3, (c) => {
    c.paint()
    const [title = "", note = ""] = c.lines
    const layer = (color) => {
      const el = c.type(
        null,
        title,
        `left:50%;top:${note ? 46 : 50}%;letter-spacing:-.05em;line-height:.95;white-space:normal;text-align:center;color:${color}`
      )
      return c.wrap(el, W - 1.2 * M, H * 0.52, (tall ? 300 : 440) * u)
    }
    const ghosts = [layer(c.accent), layer(c.pop === c.accent ? blend(c.ink, c.accent, 0.35) : c.rule)]
    const slices = Array.from({ length: 7 }, () => layer(c.ink))
    const line =
      note &&
      c.fit(
        c.add(
          null,
          "div",
          `left:50%;top:${tall ? 62 : 74}%;white-space:nowrap;line-height:1.2;font-weight:700;color:${c.dim};${c.mono}`,
          note
        ),
        W - 2 * M,
        56 * u
      )
    // The same accident every time: a number from the picture and the slice.
    const chance = (n, i) => {
      const v = Math.sin(n * 91.7 + i * 47.3) * 43758.5453
      return v - Math.floor(v)
    }
    const force = (t) =>
      Math.max(
        1 - part(t, 0, 0.45),
        1 - Math.abs(clamp((t - 1.5) / 0.16, -1, 1)),
        0.7 * (1 - Math.abs(clamp((t - 2.4) / 0.1, -1, 1)))
      )
    return (t) => {
      const n = Math.floor(t * 20)
      const f = force(t)
      const rest = 7 * u
      slices.forEach((el, i) => {
        const x = f * (chance(n, i) - 0.5) * 420 * u
        el.style.clipPath = `inset(${(i / 7) * 100 - 0.2}% -5% ${100 - ((i + 1) / 7) * 100 - 0.2}% -5%)`
        el.style.transform = `translate(-50%, -50%) ${move(x, 0)}`
        el.style.opacity = f > 0.6 && chance(n, i + 20) < 0.25 ? 0 : 1
      })
      ghosts.forEach((el, i) => {
        const side = i ? 1 : -1
        const x = side * (rest + f * 70 * u * chance(n, i + 40))
        el.style.transform = `translate(-50%, -50%) ${move(x, side * f * 14 * u)}`
      })
      if (line) {
        line.style.transform = "translate(-50%, 0)"
        line.style.clipPath = `inset(0 ${(1 - Math.round(part(t, 0.5, 0.6) * 14) / 14) * 100}% 0 0)`
      }
    }
  })

  // A departures board. Letters turn over until the right one comes up.
  define("FlapBoard", 4, (c) => {
    c.paint()
    const lines = c.lines.slice(0, 6).map((line) => line.toUpperCase())
    const most = Math.max(4, ...lines.map((line) => [...line].length))
    const gap = 8 * u
    const w = Math.min((W - 2 * M * 0.8 + gap) / most - gap, 150 * u)
    const h = Math.min(w * 1.5, (H * 0.8) / lines.length - 3 * gap)
    const face = blend(c.bg, inkOn(c.bg), 0.09)
    const wide = most * (w + gap) - gap
    const high = lines.length * (h + 3 * gap) - 3 * gap
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    const cells = []
    lines.forEach((line, row) => {
      const letters = [...line.padEnd(most)]
      letters.forEach((letter, n) => {
        const cell = c.add(
          null,
          "div",
          `left:${px((W - wide) / 2 + n * (w + gap))};top:${px((H - high) / 2 + row * (h + 3 * gap))};width:${px(w)};height:${px(h)};border-radius:${px(8 * u)};background:${face};overflow:hidden`
        )
        const text = c.add(
          cell,
          "div",
          `inset:0;display:grid;place-items:center;line-height:1;font-size:${px(Math.min(h * 0.78, w * 1.3))};font-weight:700;color:${row ? c.ink : c.pop};${c.mono}`
        )
        const flap = c.add(
          cell,
          "div",
          `left:0;right:0;top:0;height:50%;background:${blend(face, inkOn(c.bg), 0.12)};transform-origin:bottom`
        )
        c.add(cell, "div", `left:0;right:0;top:50%;height:${px(Math.max(2, 3 * u))};background:${c.bg}`)
        cells.push({ letter, text, flap, end: 0.5 + row * 0.28 + n * 0.055, seed: row * 7 + n * 3 })
      })
    })
    return (t) =>
      cells.forEach(({ letter, text, flap, end, seed }) => {
        const beat = t * 15
        const turning = t < end && (letter !== " " || t < end * 0.6)
        text.textContent = turning
          ? alphabet[(Math.floor(beat) + seed) % alphabet.length]
          : letter
        flap.style.transform = `scaleY(${turning ? 1 - (beat % 1) : 0})`
      })
  })

  define("GaugeDial", 3.5, (c) => {
    const stage = c.stage()
    const { label, text, value, show } = entry(c.lines[0] || "")
    const full = entry(c.lines[1] || "").value || (/%/.test(text) ? 100 : value * 1.25 || 1)
    const share = clamp(value / full)
    const r = (tall ? 390 : 380) * u
    const cx = W / 2
    const cy = H * (tall ? 0.46 : 0.56)
    const spot = (a, d) => {
      const angle = ((150 + a * 240) * Math.PI) / 180
      return [cx + Math.cos(angle) * d, cy + Math.sin(angle) * d]
    }
    const svg = c.svg(stage)
    const arc = `M${spot(0, r)}A${r} ${r} 0 1 1 ${spot(1, r)}`
    const base = c.path(svg, arc, `stroke:${c.soft};stroke-width:${px(66 * u)};stroke-linecap:butt`)
    const run = c.path(svg, arc, `stroke:${c.pop};stroke-width:${px(66 * u)};stroke-linecap:butt`)
    const ticks = Array.from({ length: 25 }, (_, i) => {
      const long = i % 4 ? 24 : 46
      return c.path(
        svg,
        `M${spot(i / 24, r - 58 * u)}L${spot(i / 24, r - (58 + long) * u)}`,
        `stroke:${i % 4 ? c.rule : c.dim};stroke-width:${px(6 * u)}`
      )
    })
    const needle = c.path(svg, "M0 0L1 1", `stroke:${c.ink};stroke-width:${px(16 * u)}`)
    c.circle(svg, cx, cy, 34 * u, `fill:${c.ink}`)
    const count = c.type(stage, text, `left:50%;top:${px(cy + 96 * u)};font-variant-numeric:tabular-nums`)
    c.fit(count, r * 1.25, 190 * u)
    const name = c.fit(
      c.add(
        stage,
        "div",
        `left:50%;top:${px(cy - r - (tall ? 210 : 122) * u)};white-space:nowrap;line-height:1.2;font-weight:700;color:${c.dim};${c.body}`,
        label
      ),
      W - 2 * M,
      62 * u
    )
    return (t) => {
      base.style.strokeDashoffset = 1 - both(part(t, -0.3, 0.8))
      ticks.forEach((el, i) => (el.style.strokeDashoffset = 1 - out(part(t, i * 0.02, 0.3))))
      // The needle passes its mark a little and settles.
      const p = part(t, 0.45, 1.5)
      const now = share * out(p) + 0.03 * Math.sin(p * Math.PI * 3) * (1 - p) * Math.min(1, share * 4)
      run.style.strokeDashoffset = 1 - clamp(now)
      const [x, y] = spot(now, r - 96 * u)
      needle.setAttribute("d", `M${cx} ${cy}L${x} ${y}`)
      needle.style.strokeDashoffset = 1 - out(part(t, 0, 0.4))
      count.textContent = show(value * out(p))
      count.style.transform = "translateX(-50%)"
      const k = out(part(t, -0.1, 0.6))
      name.style.transform = `translateX(-50%) ${move(0, (1 - k) * -40 * u)}`
      name.style.opacity = k
    }
  })

  define("CompareSlider", 4, (c) => {
    c.paint()
    const { pictures, words } = c.split()
    const side = (i) => {
      const color = i ? c.accent : c.bg
      const el = c.add(null, "div", `inset:0;overflow:hidden;background:${color}`)
      if (pictures[i])
        c.image(el, pictures[i], `left:0;top:0;width:${px(W)};height:${px(H)}`)
      const word = words[i]
      if (!word) return el
      const tag = pictures.length > 0
      const text = c.type(
        el,
        word,
        tag
          ? `${i ? `right:${px(M * 0.7)}` : `left:${px(M * 0.7)}`};bottom:${px(M * 0.7)};padding:.36em .6em;background:${i ? c.accent : c.ink};color:${i ? c.onAccent : c.bg};letter-spacing:-.02em`
          : `left:50%;top:50%;transform:translate(-50%,-50%);color:${i ? c.onAccent : c.ink}`
      )
      if (tag) c.fit(text, W * 0.42, 60 * u)
      else {
        Object.assign(text.style, { whiteSpace: "normal", textAlign: "center" })
        c.wrap(text, W - 2 * M, H * 0.6, (tall ? 230 : 330) * u)
      }
      return el
    }
    side(0)
    const top = side(1)
    const bar = c.add(null, "div", `left:0;top:0;width:${px(12 * u)};height:${px(H)};margin-left:${px(-6 * u)};background:${c.ink}`)
    const grip = c.add(
      bar,
      "div",
      `left:50%;top:50%;width:${px(120 * u)};height:${px(120 * u)};margin:${px(-60 * u)};border-radius:50%;background:${c.ink}`
    )
    const arrows = c.add(grip, "svg", "inset:22%")
    arrows.setAttribute("viewBox", "0 0 24 24")
    c.path(arrows, "M8 6L2 12L8 18", `stroke:${c.bg};stroke-width:3`)
    c.path(arrows, "M16 6L22 12L16 18", `stroke:${c.bg};stroke-width:3`)
    // Pictures rest where both can be seen. Words end on the second one.
    return (t) => {
      const a = both(part(t, 0.5, 1.1))
      const b = both(part(t, 2, 1.1))
      const x = W * mix(mix(1.08, pictures.length ? 0.14 : 0.42, a), pictures.length ? 0.5 : -0.08, b)
      top.style.clipPath = `inset(0 0 0 ${px(Math.max(0, x))})`
      bar.style.transform = move(x, 0)
      grip.style.transform = `scale(${1 - 0.12 * Math.max(part(t, 0.3, 0.2) - part(t, 1.6, 0.2), part(t, 1.9, 0.1) - part(t, 3.1, 0.2))})`
    }
  })

  define("CursorTap", 3.5, (c) => {
    const stage = c.stage()
    const [label = "", done = ""] = c.lines
    const h = 250 * u
    const wide = W - (tall ? 1.2 : 3) * M
    const face = c.add(
      stage,
      "div",
      `left:50%;top:50%;height:${px(h)};border-radius:${px(h / 2)};background:${c.ink};overflow:hidden`
    )
    const color = c.add(face, "div", `left:50%;top:50%;width:200%;aspect-ratio:1;border-radius:50%;background:${c.accent}`)
    const first = c.type(face, label, `left:50%;top:50%;color:${inkOn(c.ink)}`)
    const last = c.type(face, done || label, `left:50%;top:50%;color:${c.onAccent};padding-left:1.15em`)
    const tick = c.add(last, "svg", "left:0;top:.06em;width:.86em;height:.86em")
    tick.setAttribute("viewBox", "0 0 24 24")
    const check = c.path(tick, "M4 13L10 19L21 6", `stroke:${c.onAccent};stroke-width:4`)
    // The tick is already in place, so measuring the words leaves it alone.
    c.fit(first, wide - 1.3 * h, 130 * u)
    c.fit(last, wide - 1.3 * h, 130 * u)
    const hand = c.add(stage, "svg", `left:50%;top:50%;width:${px(150 * u)};height:${px(150 * u)}`)
    hand.setAttribute("viewBox", "0 0 24 24")
    const arrow = c.add(hand, "path", `fill:${c.bg};stroke:${c.ink};stroke-width:1.6;stroke-linejoin:round`)
    arrow.setAttribute("d", "M3 2L20 12.2L12.4 13.6L8.6 20.4Z")
    const tap = 1.35
    return (t) => {
      const sizes = [first, last].map((el) => el.offsetWidth + 1.3 * h)
      const p = back(part(t, -0.3, 0.6))
      const press = Math.exp(-Math.pow((t - tap) * 9, 2))
      const swap = out(part(t, tap + 0.05, 0.55))
      const w = mix(sizes[0], sizes[1], both(part(t, tap + 0.05, 0.45)))
      face.style.width = px(w)
      face.style.transform = `translate(-50%, -50%) scale(${Math.max(0, p) * (1 - 0.07 * press)})`
      color.style.transform = `translate(-50%, -50%) scale(${swap})`
      first.style.transform = `translate(-50%, -50%) ${move(0, -h * swap)}`
      last.style.transform = `translate(-50%, -50%) ${move(0, h * (1 - swap))}`
      check.style.strokeDashoffset = 1 - part(t, tap + 0.35, 0.3)
      const come = out(part(t, 0.35, 0.85))
      const go = into(part(t, tap + 0.5, 0.7))
      hand.style.transform = `${move(mix(W * 0.42, sizes[0] * 0.22, come) + go * W * 0.5, mix(H * 0.46, 10 * u, come) + go * H * 0.5)} scale(${1 - 0.14 * press})`
      hand.style.transformOrigin = "0 0"
    }
  })

  define("VoiceWave", 5, (c) => {
    const stage = c.stage()
    const [said = "", who = ""] = c.lines
    const count = tall ? 27 : 47
    const step = (W - 2 * M) / count
    const base = H * (tall ? 0.72 : 0.76)
    const bars = Array.from({ length: count }, (_, i) =>
      c.add(
        stage,
        "div",
        `left:${px(M + i * step)};top:${px(base - 110 * u)};width:${px(step * 0.56)};height:${px(220 * u)};border-radius:${px(step)};background:${c.rule}`
      )
    )
    const quote = c.type(stage, "", `left:${px(M)};top:${px(H * (tall ? 0.36 : 0.35))};white-space:normal;line-height:1.08`)
    const words = said.split(/\s+/).map((word) =>
      c.add(quote, "span", "margin-right:.24em", word)
    )
    c.wrap(quote, W - 2 * M, H * (tall ? 0.4 : 0.46), 170 * u, 60 * u)
    const name =
      who &&
      c.add(
        stage,
        "div",
        `left:${px(M)};top:${px(base + 146 * u)};white-space:nowrap;line-height:1.2;font-size:${px(48 * u)};font-weight:700;color:${c.dim};${c.body}`,
        who
      )
    const talk = c.duration * 0.72
    return (t) => {
      const at = part(t, 0, talk)
      quote.style.transform = "translateY(-50%)"
      words.forEach((el, i) => {
        const k = part(at, i / words.length - 0.02, 0.06)
        el.style.color = blend(c.rule, c.ink, k)
        el.style.transform = move(0, (1 - out(k)) * 10 * u)
      })
      bars.forEach((el, i) => {
        // Loud where a voice would be, quiet once the line is over.
        const shape = 0.25 + 0.75 * Math.abs(Math.sin(i * 1.9) * Math.cos(i * 0.63))
        const wave = 0.55 + 0.45 * Math.sin(t * (7 + (i % 5)) + i * 1.3)
        const loud = (1 - part(t, talk, 0.4)) * out(part(t, i * 0.008 - 0.1, 0.4))
        el.style.transform = `scaleY(${mix(0.06, shape * wave, loud)})`
        el.style.background = i / count <= at ? c.pop : c.rule
      })
      if (name) name.style.opacity = out(part(t, 0.3, 0.5))
    }
  })

  // Cards on a turning ring. The front one is the one to read.
  define("CardRing", 5, (c) => {
    c.paint()
    const { pictures, words } = c.split()
    const faces = (pictures.length ? pictures : words).slice(0, 8)
    const w = (tall ? 560 : 640) * u
    const h = (tall ? 720 : 620) * u
    const around = faces.length < 5 ? [...faces, ...faces] : faces
    const cards = around.map((face, i) => {
      const n = i % faces.length
      const color = [c.accent, c.ink, blend(c.bg, c.ink, 0.16)][n % 3]
      const card = c.add(
        null,
        "div",
        `left:${px((W - w) / 2)};top:${px((H - h) / 2)};width:${px(w)};height:${px(h)};border-radius:${px(34 * u)};background:${color};overflow:hidden`
      )
      if (pictures.length) c.image(card, face, "inset:0;width:100%;height:100%")
      else {
        c.type(card, String(n + 1), `left:${px(48 * u)};top:${px(44 * u)};font-size:${px(70 * u)};color:${inkOn(color)};opacity:.6`)
        const text = c.type(card, face, `left:${px(48 * u)};bottom:${px(48 * u)};white-space:normal;line-height:1;color:${inkOn(color)}`)
        c.wrap(text, w - 96 * u, h * 0.6, 130 * u, 40 * u)
      }
      const shade = c.add(card, "div", `inset:0;background:${c.bg}`)
      return { card, shade }
    })
    const n = cards.length
    const stops = Math.min(faces.length, 5) - 1
    const hold = c.duration / (stops + 1)
    return (t) => {
      let turn = 0
      for (let i = 1; i <= stops; i++) turn += both(part(t, i * hold - 0.35, 0.7))
      const enter = out(part(t, -0.3, 0.9))
      cards.forEach(({ card, shade }, i) => {
        const a = ((i - turn) / n) * Math.PI * 2 + (1 - enter) * 2.2
        const near = (Math.cos(a) + 1) / 2
        const size = mix(0.42, 1, near * near)
        card.style.transform = `${move(Math.sin(a) * W * (tall ? 0.56 : 0.4), (1 - near) * -40 * u)} scale(${size * mix(0.6, 1, enter)})`
        card.style.zIndex = Math.round(near * 100)
        shade.style.opacity = (1 - near) * 0.72
      })
    }
  })

  // The days before a date are crossed off until it comes up.
  define("CalendarDays", 4, (c) => {
    const stage = c.stage()
    const day = c.lines.findIndex((line) => /^\d{1,2}$/.test(line))
    const date = clamp(Number(c.lines[day]) || 1, 1, 31)
    const [month = "", event = ""] = c.lines.filter((_, i) => i !== day)
    const cols = 7
    const which = "jan feb mar apr may jun jul aug sep oct nov dec"
      .split(" ")
      .indexOf(month.slice(0, 3).toLowerCase())
    const year = Number(month.match(/\d{4}/)?.[0]) || 2027
    const days = Math.max(date, which < 0 ? 31 : new Date(year, which + 1, 0).getDate())
    const area = tall
      ? { x: M, y: H * 0.36, w: W - 2 * M, h: H * 0.42 }
      : { x: W * 0.47, y: H * 0.11, w: W * 0.53 - M * 0.8, h: H * 0.78 }
    const cell = Math.min(area.w / cols, area.h / 5)
    const title = c.type(stage, month, `left:${px(M)};top:${px(tall ? H * 0.17 : H * 0.36)}`)
    c.fit(title, tall ? W - 2 * M : W * 0.47 - 1.6 * M, 190 * u)
    const note =
      event &&
      c.add(
        stage,
        "div",
        `left:${px(M)};top:${px(tall ? H * 0.82 : H * 0.55)};line-height:1.15;font-weight:700;color:${c.dim};${c.body}`,
        event
      )
    if (note) c.wrap(note, tall ? W - 2 * M : W * 0.47 - 1.6 * M, H * 0.3, 72 * u, 32 * u)
    const cells = Array.from({ length: days }, (_, i) => {
      const x = area.x + (i % cols) * cell
      const y = area.y + Math.floor(i / cols) * cell
      const el = c.add(
        stage,
        "div",
        `left:${px(x)};top:${px(y)};width:${px(cell * 0.9)};height:${px(cell * 0.9)};border-radius:${px(16 * u)};display:grid;place-items:center;background:${c.soft};font-size:${px(cell * 0.38)};font-weight:700;color:${c.ink};${c.body}`,
        i + 1
      )
      return el
    })
    const target = cells[date - 1]
    target.style.zIndex = 1
    const svg = c.svg(stage)
    const crosses = cells.slice(0, date - 1).map((_, i) => {
      const x = area.x + (i % cols) * cell + cell * 0.22
      const y = area.y + Math.floor(i / cols) * cell + cell * 0.22
      const s = cell * 0.46
      return c.path(svg, `M${x} ${y + s}L${x + s} ${y}`, `stroke:${c.pop};stroke-width:${px(12 * u)}`)
    })
    const time = Math.min(1.5, crosses.length * 0.12)
    return (t) => {
      const p = out(part(t, -0.2, 0.7))
      title.style.transform = move((p - 1) * 120 * u, 0)
      cells.forEach((el, i) => {
        const k = out(part(t, (i % cols) * 0.02 + Math.floor(i / cols) * 0.04 - 0.25, 0.5))
        el.style.transform = `scale(${k})`
        el.style.opacity = i + 1 < date ? mix(1, 0.5, part(t, 0.5 + (i / date) * time, 0.2)) : 1
      })
      crosses.forEach((el, i) => {
        el.style.strokeDashoffset = 1 - part(t, 0.5 + (i / crosses.length) * time, 0.16)
      })
      const k = part(t, 0.55 + time, 0.5)
      target.style.transform = `scale(${mix(1, 1.42, back(k))})`
      target.style.background = blend(c.soft, c.accent, out(k))
      target.style.color = blend(c.ink, c.onAccent, out(k))
      if (note) {
        const n = out(part(t, 0.7 + time, 0.6))
        note.style.transform = move(0, (1 - n) * 40 * u)
        note.style.opacity = n
      }
    }
  })

  define("NoticeStack", 4.5, (c) => {
    c.paint()
    const items = c.lines.slice(0, 5).map((line) => {
      const at = line.indexOf(":")
      return at < 0 ? [line, ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()]
    })
    const h = Math.min((tall ? 230 : 196) * u, (H * 0.86) / items.length - 22 * u)
    const w = Math.min(W - 1.2 * M, 1240 * u)
    const face = light(c.bg) > 0.4 ? "#ffffff" : blend(c.bg, "#ffffff", 0.13)
    const text = inkOn(face)
    const step = h + 22 * u
    const cards = items.map(([title, body], i) => {
      const card = c.add(
        null,
        "div",
        `left:${px((W - w) / 2)};top:0;width:${px(w)};height:${px(h)};border-radius:${px(h * 0.26)};background:${face};box-shadow:0 ${px(14 * u)} ${px(44 * u)} #0000001f`
      )
      const color = i % 2 ? c.ink : c.accent
      const icon = c.add(
        card,
        "div",
        `left:${px(h * 0.19)};top:${px(h * 0.19)};width:${px(h * 0.62)};height:${px(h * 0.62)};border-radius:${px(h * 0.17)};background:${color};display:grid;place-items:center`
      )
      c.add(icon, "span", `font-size:${px(h * 0.34)};line-height:1;color:${inkOn(color)};${c.display}`, [...title][0]?.toUpperCase() || "")
      const left = h * 1.0
      const name = c.add(card, "div", `left:${px(left)};top:${body ? "30%" : "50%"};white-space:nowrap;line-height:1.2;font-weight:700;color:${text};transform:translateY(-50%);${c.body}`, title)
      c.fit(name, w - left - h * 0.3, h * 0.27)
      if (body) {
        const more = c.add(card, "div", `left:${px(left)};top:67%;white-space:nowrap;line-height:1.2;color:${blend(face, text, 0.66)};transform:translateY(-50%);${c.body}`, body)
        c.fit(more, w - left - h * 0.3, h * 0.24)
      }
      return card
    })
    const gap = Math.min(0.75, (c.duration * 0.62) / items.length)
    return (t) => {
      const here = cards.map((_, i) => back(part(t, i * gap - 0.2, 0.55)))
      cards.forEach((card, i) => {
        // Each new one lands on top and pushes the others down.
        let below = 0
        for (let n = i + 1; n < cards.length; n++) below += here[n]
        const shown = here.reduce((sum, v) => sum + v, 0)
        const top = (H - shown * step + 22 * u) / 2 + below * step
        card.style.transform = `${move(0, top - (1 - here[i]) * h * 0.6)} scale(${mix(0.86, 1, here[i])})`
        card.style.opacity = part(t, i * gap - 0.2, 0.12)
        card.style.zIndex = i
      })
    }
  })

  // ---- Between and at the end ----------------------------------------------

  // Both transitions hide the whole frame at their middle, where the cut goes.
  const deep = (color) => blend(color, "#000000", 0.3)
  define("ShapeWipe", 1, (c) => {
    const reach = Math.hypot(W, H) / 2 + 10
    const svg = c.svg()
    // The accent fills the frame. White text on a dark video would flash.
    const rings = [deep(c.accent), c.accent].map((color) => {
      const el = c.circle(svg, W / 2, H / 2, 0, "fill:none")
      el.style.stroke = color
      return el
    })
    return (t) => {
      const k = t / c.duration
      rings.forEach((el, i) => {
        // One ring grows to cover the frame, then opens from its centre.
        const outer = reach * both(part(k, i * 0.06, 0.44 - i * 0.02))
        const inner = reach * both(part(k, 0.52 + (1 - i) * 0.08, 0.4))
        const width = Math.max(0, outer - inner)
        el.setAttribute("r", inner + width / 2)
        el.style.strokeWidth = px(width)
      })
    }
  })

  define("PanelSweep", 1, (c) => {
    const count = tall ? 7 : 6
    const panels = Array.from({ length: count }, (_, i) =>
      c.add(
        null,
        "div",
        `left:-1px;width:${px(W + 2)};top:${px((i * H) / count - 1)};height:${px(H / count + 2)};background:${i % 2 ? deep(c.accent) : c.accent}`
      )
    )
    return (t) => {
      const k = t / c.duration
      panels.forEach((el, i) => {
        const late = (i / count) * 0.12
        const enter = both(part(k, late, 0.36))
        const leave = both(part(k, 0.52 + late, 0.36))
        el.style.transform = move((enter - 1 + leave) * (W + 4), 0)
      })
    }
  })

  define("TileFlip", 1, (c) => {
    const across = tall ? 5 : 8
    const down = tall ? 9 : 5
    const w = W / across
    const h = H / down
    const tiles = Array.from({ length: across * down }, (_, i) => {
      const x = i % across
      const y = Math.floor(i / across)
      const el = c.add(
        null,
        "div",
        `left:${px(x * w - 1)};top:${px(y * h - 1)};width:${px(w + 2)};height:${px(h + 2)};background:${(x + y) % 2 ? deep(c.accent) : c.accent}`
      )
      return { el, late: (x / across + y / down) / 2 }
    })
    return (t) => {
      const k = t / c.duration
      // Tiles turn to face the viewer, cover the frame, then turn away.
      for (const { el, late } of tiles) {
        const shut = both(part(k, late * 0.22, 0.24))
        const open = both(part(k, 0.54 + late * 0.22, 0.24))
        el.style.transform = `perspective(${px(900 * u)}) rotateY(${(1 - shut) * -90 + open * 90}deg)`
        el.style.opacity = shut > 0 && open < 1 ? 1 : 0
      }
    }
  })

  define("EndCard", 3.5, (c) => {
    const stage = c.stage()
    const { pictures, words } = c.split()
    const [name = "", ...rest] = words
    // The last line is the thing to do next, when there are three.
    const action =
      rest.length > 1
        ? rest.at(-1)
        : /\.\w{2,}|^@/.test(rest[0] || "")
          ? rest[0]
          : ""
    const note = rest.find((line) => line !== action) || ""
    const block = c.add(
      stage,
      "div",
      `left:0;top:0;bottom:0;width:${px(tall ? W : W * 0.055)};${tall ? `height:${px(H * 0.03)};bottom:auto` : ""};background:${c.accent};transform-origin:0 0`
    )
    const left = tall ? M : W * 0.055 + M
    const wide = W - left - M
    const logo =
      pictures[0] &&
      c.image(
        stage,
        pictures[0],
        `left:${px(left)};top:${px((tall ? 330 : 110) * u)};height:${px(170 * u)};width:auto;object-fit:contain`
      )
    const title = c.type(
      stage,
      "",
      `left:${px(left)};top:${px(H * (tall ? 0.42 : 0.43))};line-height:.96;letter-spacing:-.045em;white-space:normal`
    )
    const moving = c.words(title, name)
    c.wrap(title, wide, H * (tall ? 0.26 : 0.4), (tall ? 230 : 300) * u, 70 * u)
    const line =
      note &&
      c.add(
        stage,
        "div",
        `left:${px(left)};top:${px(H * (tall ? 0.58 : 0.7))};width:${px(wide * (action && !tall ? 0.56 : 1))};font-size:${px(52 * u)};line-height:1.25;font-weight:700;color:${c.dim};${c.body}`,
        note
      )
    const button =
      action &&
      c.fit(
        c.add(
          stage,
          "div",
          `${tall ? `left:${px(left)};top:${px(H * 0.7)}` : `right:${px(M)};top:${px(H * 0.69)}`};white-space:nowrap;padding:.62em 1em;line-height:1;font-weight:700;background:${c.accent};color:${c.onAccent};${c.body}`,
          action
        ),
        tall ? wide : wide * 0.4,
        58 * u
      )
    return (t) => {
      const p = out(part(t, -0.2, 0.7))
      block.style.transform = tall ? `scaleX(${p})` : `scaleY(${p})`
      if (logo) logo.style.opacity = out(part(t, 0, 0.5))
      title.style.transform = "translateY(-50%)"
      moving.forEach((el, i) => {
        el.style.transform = `translateY(${(1 - out(part(t, i * 0.08 - 0.15, 0.8))) * 115}%)`
      })
      if (line) {
        const k = out(part(t, 0.5, 0.6))
        line.style.transform = move(0, (1 - k) * 40 * u)
        line.style.opacity = k
      }
      if (button) {
        const k = back(part(t, 0.9, 0.5))
        const press = Math.exp(-Math.pow((t - 2) * 7, 2))
        button.style.transform = `scale(${Math.max(0, k) * (1 - 0.06 * press)})`
        button.style.transformOrigin = tall ? "left" : "right"
      }
    }
  })

  // ---- Start ---------------------------------------------------------------

  const list = [...root.querySelectorAll("[data-shot]")]
    .map(create)
    .filter(Boolean)
  for (const shot of list) shot.prepare()
  let time = 0
  function render() {
    for (const shot of list)
      if (
        time >= shot.start - 0.001 &&
        time < shot.start + shot.duration + 0.001
      )
        shot.draw(clamp(time - shot.start, 0, shot.duration))
  }
  // Export waits for this before it captures the first frame.
  const hf = (window.__hf = window.__hf || {})
  hf.buildReady = hf.buildReady || {}
  hf.buildReady.shots = (async () => {
    await Promise.all(waiting)
    await Promise.all(
      list.flatMap(({ font }) =>
        [
          `${heavy(font)} 40px "${font}"`,
          "700 40px Inter",
          "400 40px 'IBM Plex Mono'",
          "700 40px 'IBM Plex Mono'",
        ].map((face) => document.fonts.load(face).catch(() => {}))
      )
    )
    for (const shot of list) shot.refit()
    render()
  })()
  window.addEventListener("hf-seek", (event) => {
    time = event.detail.time
    render()
  })
  // A video made only of shots has no timeline of its own, so register one. An
  // animation added later replaces it.
  const id = root.getAttribute("data-composition-id")
  const timelines = (window.__timelines = window.__timelines || {})
  if (!timelines[id]) {
    const total = () => number(root, "data-duration")
    const seek = (value) => {
      time = clamp(Number(value) || 0, 0, total())
      render()
      return control
    }
    const clock = (value) => (value === undefined ? time : seek(value))
    const control = {
      seek,
      time: clock,
      totalTime: clock,
      duration: total,
      totalDuration: total,
      play: () => control,
      pause: () => control,
      paused: () => true,
      timeScale: () => 1,
      getChildren: () => [],
      globalTime: (value) => (value === undefined ? time : value),
      startTime: () => 0,
      labels: {},
    }
    timelines[id] = control
  }
  render()
})()
