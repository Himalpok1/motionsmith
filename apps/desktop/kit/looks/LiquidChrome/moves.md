do: Metal swells out of nothing with one soft overshoot, then never stops.
do: It keeps flowing on slow sine waves, and turns slowly.
do: Work out normals from the same function, so reflections flow too.
do: Metal shows only its surroundings: build a sky, dark horizon and lamps.
do: Huge flat type slides in from opposite sides in 1s, then drifts a little.
do: To change the scene, let the metal grow until it covers the frame.
never: Grey metal without reflections, a second bright colour, hidden words.
check: The metal has another outline in each still. Its lower half shows the bg.
bg: #ff4fa3
ink: #16040f
accent: #f4f2f6
font: Archivo Black

<style>
#part { background: #ff4fa3; }
#part canvas { position: absolute; inset: 0; }
#part b { position: absolute; left: 0; width: 100%; text-align: center; white-space: nowrap;
  font: 400 510px/1 "Archivo Black"; letter-spacing: -.075em; color: #16040f; }
</style>
<b style="top: 24px" data-layout-allow-occlusion>SUPER</b>
<b style="top: 502px" data-layout-allow-occlusion>STAR</b><canvas width="1920" height="1080"></canvas>
<script>
scene3d(document.querySelector("#part canvas"), ({ THREE, scene, camera, renderer }) => {
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  camera.position.z = 8.4
  // The studio it reflects: bright sky, hard dark horizon, the page colour below, two lamps.
  const studio = new THREE.Scene(), paint = document.createElement("canvas").getContext("2d")
  paint.fillStyle = paint.createLinearGradient(0, 0, 0, 150)
  for (const stop of ["0 #fff", "0.2 #86a9e8", "0.42 #eef4ff", "0.5 #fff", "0.51 #140618", "0.62 #4d1238",
    "0.8 #ff4fa3", "1 #ffd3e8"]) paint.fillStyle.addColorStop(...stop.split(" "))
  paint.fillRect(0, 0, 300, 150)
  const map = new THREE.CanvasTexture(paint.canvas), side = THREE.DoubleSide
  map.colorSpace = THREE.SRGBColorSpace
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 64), new THREE.MeshBasicMaterial({ map, side })))
  for (const [w, h, x, y, z] of [[7, 1.6, -2, 6, 4], [0.9, 7, -6, 1, 3]]) {
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 6), side })
    const lamp = new THREE.PlaneGeometry(w, h).lookAt(new THREE.Vector3(x, y, z)).translate(x, y, z)
    studio.add(new THREE.Mesh(lamp, glow))
  }
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studio, 0.006).texture
  const chrome = new THREE.MeshStandardMaterial({ color: "#f4f2f6", metalness: 1, roughness: 0.04 })
  const ball = (...size) => new THREE.Mesh(new THREE.SphereGeometry(...size), chrome)
  const star = ball(1, 220, 140), drops = [ball(0.3, 48, 32), ball(0.18, 48, 32), ball(0.24, 48, 32)]
  scene.add(star, ...drops)
  const { position, normal } = star.geometry.attributes, rest = position.array.slice(), e = 0.004
  // Distance from the centre in a direction: a five-pointed star plus slow waves.
  const reach = (x, y, z, t) => 1.1 + 0.4 * (1 - z * z) ** 2 * Math.cos(5 * Math.atan2(x, y))
    + 0.14 * Math.sin(1.9 * x + 1.3 * t) * Math.cos(1.6 * y - 0.9 * t) + 0.1 * Math.sin(2.7 * y + 1.6 * t)
  return (time) => {
    for (let i = 0; i < rest.length; i += 3) {
      const [x, y, z] = rest.slice(i, i + 3), r = reach(x, y, z, time)
      const rise = (a, b, c) => (reach(x + a, y + b, z + c, time) - r) / e
      const slope = [rise(e, 0, 0), rise(0, e, 0), rise(0, 0, e)]
      const along = slope[0] * x + slope[1] * y + slope[2] * z
      position.array.set([x * r, y * r, z * r], i)
      normal.array.set([x, y, z].map((n, k) => n - (slope[k] - along * n) / r), i)
    }
    position.needsUpdate = normal.needsUpdate = true
    const grow = 1 - Math.exp(-3.2 * (time + 0.25)) * Math.cos(time * 5), turn = time * 0.55
    star.scale.setScalar(grow)
    star.rotation.set(0.1, 0.5 * Math.sin(time * 0.8), time * 0.12 - 0.2)
    drops.forEach((drop, i) =>
      drop.position.set(Math.cos(i * 2.2 + turn) * 3.6 * grow, Math.sin(i * 2.2 + turn) * 1.9 * grow, 1))
    const slide = 24 - 8 * time + 400 * 2 ** (-10 * time)
    document.querySelectorAll("#part b").forEach((b, i) => (b.style.translate = `${i ? slide : -slide}px`))
  }
}, { start: 0, fov: 38 })
</script>
