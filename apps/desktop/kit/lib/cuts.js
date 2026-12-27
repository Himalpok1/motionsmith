// The movement of pictures that `beats cut` lays on a song. Each one is a plain
// <video> or <img> with data-cut:
//
//   <img class="clip" id="cut-3" data-cut="loud" data-hits="0.5 1"
//        src="assets/photo.jpg" data-start="4" data-duration="1.5" …>
//
// A picture lands slightly large on its beat and settles. Photos drift so they
// never stand still. data-hits are the beats inside a loud picture, in seconds
// after its start, and each gives a small push. Every frame is a function of
// time, so preview, stills and export match.
;(() => {
  const root = document.querySelector("[data-composition-id]")
  if (!root) return
  const clamp = (v) => Math.min(1, Math.max(0, v))
  const number = (el, name) => parseFloat(el.getAttribute(name)) || 0
  const land = { quiet: 0.03, medium: 0.06, loud: 0.1, lift: 0.22 }
  const list = [...root.querySelectorAll("[data-cut]")].map((el, i) => ({
    el,
    still: el.tagName === "IMG",
    start: number(el, "data-start"),
    length: number(el, "data-duration") || 1,
    size: land[el.dataset.cut] ?? 0.05,
    hits: (el.dataset.hits || "").split(/\s+/).filter(Boolean).map(Number),
    // Neighbours drift different ways, so two photos never look like one.
    way: [
      [1, 0.4],
      [-1, -0.3],
      [0.3, -1],
      [-0.5, 1],
    ][i % 4],
    grow: i % 2 === 0,
  }))
  let time = 0
  function render() {
    for (const c of list) {
      const t = time - c.start
      if (t < -0.05 || t > c.length + 0.05) continue
      const p = clamp(t / c.length)
      let scale = 1 + c.size * Math.exp(-Math.max(0, t) * 9)
      for (const hit of c.hits)
        if (t >= hit) scale += 0.035 * Math.exp(-(t - hit) * 11)
      let x = 0
      let y = 0
      if (c.still) {
        // Move at the same speed however long the photo stays.
        const travel = Math.min(0.09, 0.022 * c.length + 0.015)
        scale += 0.03 + travel * (c.grow ? p : 1 - p)
        x = c.way[0] * (p - 0.5) * travel * 34
        y = c.way[1] * (p - 0.5) * travel * 34
        // Stay inside the extra picture the scale gives.
        const room = ((scale - 1) / 2) * 100
        x = Math.min(room, Math.max(-room, x))
        y = Math.min(room, Math.max(-room, y))
      }
      // Separate properties, so an effect can still use transform.
      c.el.style.scale = scale.toFixed(5)
      c.el.style.translate = `${x.toFixed(3)}% ${y.toFixed(3)}%`
      // Export shows a still in place of a video. Move it too.
      const frame = c.el.nextElementSibling
      if (frame?.classList.contains("__render_frame__")) {
        frame.style.scale = c.el.style.scale
        frame.style.translate = c.el.style.translate
      }
    }
  }
  window.addEventListener("hf-seek", (event) => {
    time = event.detail.time
    render()
  })
  const id = root.getAttribute("data-composition-id")
  const timelines = (window.__timelines = window.__timelines || {})
  // A video with only cuts has no timeline of its own, so register one.
  if (!timelines[id]) {
    const total = () => number(root, "data-duration")
    const seek = (value) => {
      time = Math.min(total(), Math.max(0, Number(value) || 0))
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
