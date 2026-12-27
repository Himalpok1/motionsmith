// One Three.js scene, drawn from the video's own clock. Load it with the import
// map in PLAYBOOK.md. Every frame is a function of `time`, so preview, stills
// and export always match.
import * as THREE from "three"

export { THREE }

// During export, page timers run on film time and stand still within a frame.
// Reading splat depths back from the GPU polls with a timer, so it needs real
// ones until the frame is sorted.
async function onWallClock(work) {
  const real = window.__HF_VIRTUAL_TIME__?.originalSetTimeout
  if (!real) return work()
  const filmTime = window.setTimeout
  window.setTimeout = real
  try {
    return await work()
  } finally {
    window.setTimeout = filmTime
  }
}

// setup({ THREE, scene, camera, renderer, spark }) builds the scene once and
// returns draw(time), called with seconds since `start`. It may be async.
// Pass { splats: true } to render Gaussian splats with Spark.
export function scene3d(canvas, setup, options = {}) {
  const { start = 0, fov = 40, splats = false, background } = options
  const width = canvas.width
  const height = canvas.height
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !splats,
    alpha: !background,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  const scene = new THREE.Scene()
  if (background) scene.background = new THREE.Color(background)
  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 500)
  camera.position.z = 6
  let draw
  let sorter
  let time = 0
  let drawing
  const ready = (async () => {
    let spark
    if (splats) {
      spark = await import("spark")
      // Splats are only updated and sorted when this file asks, so a frame is
      // never captured with the order of an earlier one.
      sorter = new spark.SparkRenderer({ renderer, autoUpdate: false })
      scene.add(sorter)
    }
    draw = await setup({ THREE, scene, camera, renderer, spark })
    if (typeof draw !== "function")
      throw Error("scene3d: setup must return a draw(time) function")
    await render()
  })()
  // Draws the newest time. Seeks that arrive while splats are sorting share
  // one more pass instead of queueing up.
  function render() {
    if (!sorter) {
      draw(Math.max(0, time - start))
      renderer.render(scene, camera)
      return
    }
    drawing ??= (async () => {
      try {
        let drawn
        while (drawn !== time) {
          drawn = time
          draw(Math.max(0, drawn - start))
          scene.updateMatrixWorld()
          camera.updateMatrixWorld()
          await onWallClock(() => sorter.update({ scene, camera }))
          renderer.render(scene, camera)
        }
      } finally {
        drawing = undefined
      }
    })()
    return drawing
  }
  // Export waits for this before it captures the first frame.
  const hf = (window.__hf = window.__hf || {})
  hf.buildReady = hf.buildReady || {}
  hf.buildReady["scene3d-" + (canvas.id || Object.keys(hf.buildReady).length)] =
    ready
  window.addEventListener("hf-seek", (event) => {
    time = event.detail.time
    if (draw && !sorter) render()
    else event.detail.waitUntil?.(ready.then(render))
  })
  return ready
}
