do: Points gather from a loose cloud into the subject over 1.5 to 2 seconds.
do: Each point has its own fixed place and lag, so they arrive as a stream.
do: Then hold the form while the camera orbits it slowly.
do: To end the scene, the points drift apart again.
do: 20,000 to 80,000 soft points, scale 0.006 to 0.03. Vary size and opacity.
do: Two or three related hues, with a few bright accents. Quiet small text.
never: New random numbers per frame, solid surfaces, or text over the form.
check: Early stills show a loose cloud closing in. Later the form has turned.
bg: #060913
ink: #dbe6ff
accent: #47c0f5
font: Inter

<style>
#part { background: #060913; }
#part canvas { position: absolute; inset: 0; }
#part p { position: absolute; left: 1330px; top: 830px; margin: 0; font: 400 42px/1.4 Inter; color: #dbe6ff; }
</style>
<canvas width="1920" height="1080"></canvas>
<p>One long thread,<br>copied in every cell</p>
<script>
scene3d(document.querySelector("#part canvas"), async ({ THREE, scene, camera, spark }) => {
  const count = 40000, random = seeded(12), turn = new THREE.Quaternion()
  const ball = (radius) => {
    const z = random() * 2 - 1, a = random() * Math.PI * 2, flat = Math.sqrt(1 - z * z)
    return new THREE.Vector3(Math.cos(a) * flat, Math.sin(a) * flat, z).multiplyScalar(radius)
  }
  // Put any form here: a function that returns a random place on it. This one is a
  // double helix, where every fourth point sits on a rung between the two strands.
  const form = (i) => {
    const rung = i % 4 === 0, along = random() * 2 - 1, x = rung ? Math.round(along * 22) / 22 : along
    const reach = rung ? random() * 2 - 1 : i % 2 ? 1 : -1
    const place = new THREE.Vector3(x * 3.6, Math.cos(x * 8) * reach, Math.sin(x * 8) * reach)
    return place.add(ball((rung ? 0.05 : 0.17) * Math.sqrt(random())))
  }
  // Every random value is picked once, here. Frames only read them.
  const points = Array.from({ length: count }, (_, i) => {
    const home = form(i), bright = random() < 0.02, hue = 0.55 + ((home.x + 3.6) / 7.2) * 0.33
    return { home, loose: ball(3 + random() * 4), lag: random() * 0.35, opacity: 0.35 + random() * 0.6,
      size: new THREE.Vector3().setScalar(bright ? 0.026 : 0.007 + random() * 0.012),
      color: new THREE.Color().setHSL(hue, 0.9, bright ? 0.88 : 0.62) }
  })
  const center = new THREE.Vector3()
  const place = ({ home, loose, lag }, time) => {
    const gather = Math.min(1, Math.max(0, ((time + 0.6) / 2.3) * 1.35 - lag))
    return center.lerpVectors(loose, home, 1 - (1 - gather) ** 3)
  }
  const mesh = new spark.SplatMesh({
    constructSplats: (splats) => {
      for (const p of points) splats.pushSplat(place(p, 0), p.size, turn, p.opacity, p.color)
    },
  })
  await mesh.initialized
  scene.add(mesh)
  mesh.rotation.z = 0.32
  return (time) => {
    points.forEach((p, i) => mesh.packedSplats.setSplat(i, place(p, time), p.size, turn, p.opacity, p.color))
    mesh.packedSplats.needsUpdate = true
    const angle = time * 0.16 - 0.35
    camera.position.set(Math.sin(angle) * 7, 0, Math.cos(angle) * 7)
    camera.lookAt(0, 0, 0)
    document.querySelector("#part p").style.opacity = Math.min(1, Math.max(0, (time - 1.3) / 0.9))
  }
}, { start: 0, fov: 42, splats: true, background: "#060913" })
</script>
