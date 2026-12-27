do: Bricks fall straight down from just above and stop dead. No bounce.
do: On landing, one tiny squash of 4 percent. Next brick 30 to 60ms later.
do: Bottom rows first. No brick lands before the one that holds it up.
do: One grid: cell 1x1, brick 1.2 high, stud radius 0.3, gaps of 0.02.
do: The camera turns slowly round the model, 15 to 25 degrees in a shot.
do: To change the scene, take the model apart upwards in reverse order.
never: Bricks without support, bricks that come from the side, brand names.
check: At 0.5s the model is half built, with the next bricks still in the air.
bg: #ffe07a
ink: #1b5c8f
accent: #e3342f
font: Nunito

<style>
#part { background: #ffe07a; }
#part canvas { position: absolute; inset: 0; }
#part b { position: absolute; left: 1130px; font: 900 250px/1 Nunito; letter-spacing: -11px; color: #1b5c8f; }
</style>
<canvas width="1920" height="1080"></canvas>
<b style="top: 540px">off</b><b style="top: 320px">Lift</b>
<script>
scene3d(document.querySelector("#part canvas"), ({ THREE, scene, camera, renderer }) => {
  const key = new THREE.DirectionalLight("#fffaf2", 2.6)
  key.position.set(-5, 9, 6)
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0004
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 })
  const shade = new THREE.ShadowMaterial({ color: "#a8741a", opacity: 0.35 })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), shade)
  renderer.shadowMap.enabled = key.castShadow = ground.receiveShadow = true
  scene.add(key, ground, new THREE.HemisphereLight("#ffffff", "#fff3d6", 2))
  const colours = { r: "#e3342f", y: "#ffc21a", b: "#1f6fe0", g: "#28a745", w: "#ffffff" }
  const bricks = [], stud = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 28)
  // A brick two cells deep. Its slight bevel catches the light.
  const add = (x, y, z, wide, letter) => {
    const material = new THREE.MeshStandardMaterial({ color: colours[letter], roughness: 0.35 })
    const w = wide / 2 - 0.05, bevel = { bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }
    const front = [[-w, 0.05], [w, 0.05], [w, 1.15], [-w, 1.15]].map((p) => new THREE.Vector2(...p))
    const body = new THREE.ExtrudeGeometry(new THREE.Shape(front), { depth: 1.9, ...bevel })
    const brick = new THREE.Group().add(new THREE.Mesh(body.translate(0, 0, -0.95), material))
    for (let i = 0.5; i < wide; i++) for (const side of [-0.5, 0.5])
      brick.add(new THREE.Mesh(stud.clone().translate(i - wide / 2, 1.28, side), material))
    brick.traverse((mesh) => (mesh.castShadow = mesh.receiveShadow = true))
    scene.add(brick)
    bricks.push({ brick, x: x + wide / 2, y: y * 1.2, z })
  }
  for (let i = 0; i < 6; i++) add((i % 3) * 3 - 4.5, 0, i < 3 ? -1 : 1, 3, "g")
  // Read from the bottom row up. Equal letters side by side make one brick.
  const plan = ["r..y..r", "rrwwwrr", ".rwwwr.", "..www..", "..wbw..", "..www..", "..rrr..", "...r..."]
  plan.forEach((row, y) => [...row.matchAll(/([a-z])\1*/g)].forEach((run) =>
    add(run.index - 3.5, y + 1, 0, run[0].length, run[1])))
  // From 1 in the air to 0 on the ground, with t in seconds since landing.
  const air = (t) => (t < 0 ? 1 - Math.max(0, 1 + t / 0.3) ** 2 : 0)
  return (time) => {
    bricks.forEach(({ brick, x, y, z }, i) => {
      const t = time + 0.3 - i * 0.055, squash = t < 0 ? 0 : 0.04 * Math.exp(-t * 12)
      brick.visible = t > -0.3
      brick.position.set(x, y + air(t) * 3, z)
      brick.scale.set(1 + squash, 1 - squash, 1 + squash)
    })
    document.querySelectorAll("#part b").forEach((word, i) =>
      (word.style.translate = `0 ${air(time - 1.4 - i * 0.2) * -900}px`))
    camera.position.set(4.3 + Math.sin(0.6 - time * 0.09) * 26, 9.5, Math.cos(0.6 - time * 0.09) * 26)
    camera.lookAt(4.3, 5.2, 0)
  }
}, { start: 0, fov: 30 })
</script>
