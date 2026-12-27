do: Things grow out of the ground with a small overshoot, never fade in.
do: Grow from the centre of the island outwards, 40 to 80ms apart.
do: The island turns slowly the whole time. The camera keeps its distance.
do: Flat shading on every mesh. Nudge corners so no two faces match.
do: Water moves: shift its corners on a slow sine. Clouds drift.
do: One low warm sun with real shadows. Its angle tells the time of day.
never: Smooth shading, regular shapes, a tilted camera, or a floor below.
check: All surfaces are flat triangles. Later stills show the island turned.
bg: #ffe3c4
ink: #7a3f2b
accent: #3aa6b9
font: Outfit

<style>
#part { background: #ffe3c4; color: #7a3f2b; font: 700 165px/.95 Outfit; letter-spacing: -.05em; }
#part canvas { position: absolute; inset: 0; }
#part h1 { position: absolute; left: 1235px; top: 370px; margin: 0; font: inherit; }
</style>
<canvas width="1920" height="1080"></canvas><h1>Safe<br>harbour</h1>
<script>
scene3d(document.querySelector("#part canvas"), ({ THREE, scene, camera, renderer }) => {
  const world = new THREE.Group(), random = seeded(7), tube = (...size) => new THREE.CylinderGeometry(...size)
  const sun = new THREE.DirectionalLight("#ffe9cc", 3).translateX(-7).translateY(5).translateZ(6)
  sun.castShadow = renderer.shadowMap.enabled = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 })
  scene.add(world, sun, new THREE.HemisphereLight("#d8f0ff", "#e8a77c", 1.9))
  // Nudges corners by up to `rough`. Matching corners move together, or it would tear open.
  const solid = (parent, geometry, color, y, rough = 0) => {
    const p = geometry.attributes.position, seen = {}
    for (let i = 0; i < p.count; i++) {
      const corner = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => +n.toFixed(3))
      p.setXYZ(i, ...(seen[corner] ??= corner.map((n) => n + (random() - 0.5) * rough)))
    }
    const material = new THREE.MeshStandardMaterial({ color, flatShading: true })
    const mesh = new THREE.Mesh(geometry.translate(0, y, 0), material)
    parent.add(mesh)
    return Object.assign(mesh, { castShadow: true, receiveShadow: true })
  }
  const sea = solid(world, new THREE.RingGeometry(0.1, 3.3, 30, 5).rotateX(-Math.PI / 2), "#3aa6b9", 0)
  solid(world, tube(3.25, 0.2, 2.1, 14, 3), "#9b6b4a", -1.27, 0.25)
  solid(world, tube(2.2, 2.6, 0.4, 15), "#f0d39a", 0.05, 0.2)
  solid(world, tube(1.7, 2, 0.4, 13), "#7fb552", 0.25, 0.2)
  const plants = [], plant = (x, z, ...pieces) => {
    plants.push(new THREE.Group().translateX(x).translateY(0.42).translateZ(z))
    for (const piece of pieces) solid(plants.at(-1), ...piece)
  }
  plant(0, 0, [tube(0.36, 0.55, 1.9, 9, 3), "#ffffff", 0.95, 0.05], [tube(0.47, 0.52, 0.45, 9), "#e2593b", 1],
    [tube(0.24, 0.24, 0.4, 7), "#f0d39a", 2.1], [tube(0, 0.42, 0.4, 7), "#e2593b", 2.48])
  const cone = (i, s) => [tube(0, (0.45 - i / 10) * s, 0.55 * s, 7), "#3f7d4e", (0.3 + i * 0.3) * s, 0.06]
  const tree = (x, z, s) => plant(x, z, cone(0, s), cone(1, s), cone(2, s))
  // From the centre outwards: plants grow in the order they are listed.
  tree(0.9, 0.5, 0.8), tree(-1, -0.5, 1), tree(1, -0.7, 1.2), tree(-0.4, -1.3, 1.1), tree(-1.4, 0.4, 0.7)
  world.add(...plants)
  const puff = (size) => solid(world, new THREE.IcosahedronGeometry(size, 1), "#ffffff", 2.4, 0.06)
  const cloud = [puff(0.24), puff(0.34), puff(0.22)], p = sea.geometry.attributes.position
  const pop = (t) => (t <= 0 ? 0.001 : t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2)
  return (time) => {
    plants.forEach((group, i) => group.scale.setScalar(pop((time + 0.25 - i * 0.08) / 0.6)))
    cloud.forEach((part, i) => part.position.set(1.5 + i * 0.35 + 0.2 * Math.sin(time * 0.5), 0, 1.2))
    for (let i = 0; i < p.count; i++) p.setY(i, 0.05 * Math.sin(time * 2 + p.getX(i) * 3 + p.getZ(i) * 2))
    p.needsUpdate = true
    world.rotation.y = time * 0.28 - 0.6
    camera.position.set(2, 3.5, 12)
    camera.lookAt(2, 0.75, 0)
  }
}, { start: 0, fov: 30 })
</script>
