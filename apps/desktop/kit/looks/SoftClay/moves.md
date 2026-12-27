do: Objects drop, stretch as they fall, squash on contact, bounce and settle.
do: Keep the volume: when it gets flatter it gets wider. Each bounce is smaller.
do: Hide each object until its drop starts, or its shadow gives it away.
do: After landing, objects turn slowly. The camera moves on one slow arc.
do: Matte and rounded: roughness 0.75, no metal, no textures, thick shapes.
do: Real contact shadows on a floor in the background colour. Key upper left.
never: Hard edges, shiny surfaces, or objects that pass through each other.
check: One object is in the air while another is squashed flat on the floor.
bg: #ffd9c7
ink: #2450dc
accent: #ff6b4a
font: Nunito

<style>
#part { background: #ffd9c7; color: #2450dc; font: 900 230px/.95 Nunito; letter-spacing: -.04em; }
#part canvas { position: absolute; inset: 0; }
#part h1 { position: absolute; left: 1130px; top: 330px; margin: 0; font: inherit; }
</style>
<canvas width="1920" height="1080"></canvas>
<h1>Fresh<br>fruit</h1>
<script>
scene3d(document.querySelector("#part canvas"), ({ THREE, scene, camera, renderer }) => {
  const key = new THREE.DirectionalLight("#fff4e8", 2.6), rim = new THREE.DirectionalLight("#ffb27a", 1.2)
  key.position.set(-4, 7, 5)
  rim.position.set(5, 3, -6)
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 9
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -4 })
  const shade = new THREE.ShadowMaterial({ color: "#c0563a", opacity: 0.26 })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), shade)
  renderer.shadowMap.enabled = key.castShadow = floor.receiveShadow = true
  scene.add(key, rim, floor, new THREE.HemisphereLight("#ffffff", "#ffc9b0", 2.1))
  // A round lump of clay: its outline from bottom to top, as [radius, height].
  const lump = (...points) => new THREE.LatheGeometry(
    new THREE.SplineCurve(points.map((p) => new THREE.Vector2(...p))).getPoints(60), 72)
  const stem = (y) => new THREE.CapsuleGeometry(0.09, 0.32, 12, 24).rotateZ(-0.3).translate(0.05, y, 0)
  // Its pieces stand on y = 0 of the group, so it squashes against the floor.
  const clay = (start, x, z, ...pieces) => {
    const group = new THREE.Group()
    for (const [geometry, color] of pieces) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.75 }))
      mesh.castShadow = true
      group.add(mesh)
    }
    scene.add(group)
    return { group, start, x, z }
  }
  const pear = lump([0, 0], [0.6, 0.05], [0.95, 0.65], [0.62, 1.4], [0.42, 1.95], [0.25, 2.25], [0, 2.3])
  const apple = lump([0, 0.08], [0.45, 0], [0.86, 0.35], [0.95, 0.85], [0.7, 1.35], [0.3, 1.42], [0, 1.25])
  const berry = new THREE.SphereGeometry(0.42, 48, 32).translate(0, 0.42, 0)
  const items = [clay(-0.6, -1.9, -0.5, [pear, "#ffc53d"], [stem(2.4), "#ff6b4a"]),
    clay(-0.45, 0.35, 0.2, [apple, "#ff6b4a"], [stem(1.5), "#3d6bff"]),
    clay(0.25, -0.75, 1.5, [berry, "#3d6bff"])]
  return (time) => {
    for (const { group, start, x, z } of items) {
      const t = time - start, fall = 0.55, since = t - fall, fade = Math.exp(-3.4 * since)
      const height = since < 0 ? 4 * (1 - (t / fall) ** 2) : Math.abs(Math.sin(since * 7)) * 1.15 * fade
      const tall = since < 0 ? 1 + 0.25 * (t / fall) : 1 - Math.cos(since * 14) * 0.3 * fade
      group.visible = t >= 0
      group.position.set(x, height, z)
      group.scale.set(1 / Math.sqrt(tall), tall, 1 / Math.sqrt(tall))
      group.rotation.y = time * 0.5
    }
    camera.position.set(1.4 + Math.sin(time * 0.06 - 0.12) * 10, 2.6, Math.cos(time * 0.06 - 0.12) * 10)
    camera.lookAt(1.4, 1.15, 0)
  }
}, { start: 0, fov: 30 })
</script>
