// Connects an anime.js timeline to the video's clock. Load after
// anime.umd.min.js, then call motion(timeline) once everything is added.
;(() => {
  window.motion = (timeline, id) => {
    const root = document.querySelector("[data-composition-id]")
    id ??= root.getAttribute("data-composition-id")
    const total = Number(root.getAttribute("data-duration"))
    let now = 0
    const seek = (seconds) => {
      now = Math.min(Math.max(0, Number(seconds) || 0), total)
      // Past its last tween a timeline holds its final state.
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
    timeline.pause()
    // Put every element in its starting state now, not when its first tween
    // begins, so nothing shows before its entrance.
    timeline.init()
    seek(0)
    window.__timelines = window.__timelines || {}
    window.__timelines[id] = control
    return control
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
