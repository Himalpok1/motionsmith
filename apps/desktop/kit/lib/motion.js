// Connects an anime.js timeline to the video's clock. Load after
// anime.umd.min.js, then call motion(timeline) once everything is added.
;(() => {
  const connect = (list) => {
    const root = document.querySelector("[data-composition-id]")
    const total = Number(root.getAttribute("data-duration"))
    let now = 0
    const seek = (seconds) => {
      now = Math.min(Math.max(0, Number(seconds) || 0), total)
      // Past its last tween a timeline holds its final state.
      for (const timeline of list)
        timeline.seek(Math.min(now * 1000, timeline.duration))
      return control
    }
    const control = {
      seek,
      time: (value) => (value === undefined ? now : seek(value)),
      totalTime: (value) => (value === undefined ? now : seek(value)),
      duration: () => total,
      totalDuration: () => total,
      play: () => control,
      pause: () => control,
      paused: () => true,
      timeScale: () => 1,
      getChildren: () => [],
      // Checks convert a tween's own time to the video's time.
      globalTime: (value) => (value === undefined ? now : value),
      startTime: () => 0,
      labels: {},
    }
    return control
  }
  window.motion = (timeline, id) => {
    id ??= document
      .querySelector("[data-composition-id]")
      .getAttribute("data-composition-id")
    // Not a copy, because a part can still add its timeline later.
    const list = Array.isArray(timeline) ? timeline : [timeline]
    const control = connect(list)
    for (const one of list) {
      one.pause()
      // Put every element in its starting state now, not when its first tween
      // begins, so nothing shows before its entrance.
      one.init()
    }
    control.seek(0)
    window.__timelines = window.__timelines || {}
    window.__timelines[id] = control
    return control
  }
  // A long video can be built in parts that `parts join` puts in one page. The
  // script of a part only finds elements in its own clips, the ones with
  // data-in-part, so two parts can use the same class names. Its timelines wait
  // in motion.parts for the script that connects all of them.
  motion.parts = []
  motion.part = (n, run) => {
    const mine = `[data-in-part="${n}"]`
    const inside = `:is(html, body, [data-composition-id], ${mine}, ${mine} *)`
    const all = (selector) => {
      // Complain about a mistake in the selector itself.
      document.createDocumentFragment().querySelector(selector)
      const own = ":is(" + selector + ")" + inside
      return document.querySelectorAll(own)
    }
    const find = {
      querySelectorAll: all,
      querySelector: (selector) => all(selector)[0] ?? null,
      getElementsByTagName: (name) => all(name),
      getElementsByClassName: (names) =>
        all(
          names
            .trim()
            .split(/\s+/)
            .map((name) => "." + CSS.escape(name))
            .join("")
        ),
    }
    const anime = window.anime?.createScope({
      root: { current: { querySelectorAll: all } },
    })
    const scoped = (work) => {
      // Searches that start at the stage or the page stay in the part as well.
      const pages = [
        document.documentElement,
        document.body,
        document.querySelector("[data-composition-id]"),
      ]
      const before = pages.map((el) => Object.getOwnPropertyDescriptors(el))
      for (const el of pages)
        for (const [name, value] of Object.entries(find))
          Object.defineProperty(el, name, { value, configurable: true })
      try {
        return anime ? anime.execute(work) : work()
      } finally {
        pages.forEach((el, i) => {
          for (const name of Object.keys(find)) {
            delete el[name]
            if (before[i][name])
              Object.defineProperty(el, name, before[i][name])
          }
        })
      }
    }
    const view = new Proxy(document, {
      get(target, name) {
        if (Object.hasOwn(find, name)) return find[name]
        const value = target[name]
        return typeof value === "function" ? value.bind(target) : value
      },
      set(target, name, value) {
        target[name] = value
        return true
      },
    })
    const collect = (timeline) => {
      timeline.pause()
      scoped(() => timeline.init())
      const one = {
        get duration() {
          return timeline.duration
        },
        pause: () => {},
        init: () => {},
        seek: (time) => scoped(() => timeline.seek(time)),
      }
      motion.parts.push(one)
      return connect([one]).seek(0)
    }
    if (!run) return { document: view, motion: collect }
    scoped(() => run(collect, view))
  }
  // Repeatable randomness. Math.random() would change between frames.
  window.seeded = (seed = 1) => {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
})()
