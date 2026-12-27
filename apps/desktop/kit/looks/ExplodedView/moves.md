do: The closed product turns slowly for a second, before anything opens.
do: Then all parts separate at the same moment, along one shared axis.
do: Each part goes its own distance, on inOutQuint over 1.1 seconds.
do: Lines draw level from each part, then labels follow, top to bottom.
do: While one part is named, the others dim slightly.
do: At the end everything closes again with a firm stop.
never: Parts that leave the axis, wrong order, labels that lose their part.
check: Closed in the first frame, a stack of parts later. Labels in one column.
bg: #e9ebee
ink: #15181d
accent: #ff6a2b
font: Inter

<style>
#part { background: #e9ebee; }
#part canvas, #part svg { position: absolute; inset: 0; }
#part text { font: 700 56px Inter; letter-spacing: -.03em; fill: #15181d; }
</style>
<canvas width="1920" height="1080"></canvas><svg viewBox="0 0 1920 1080">
<text x="110" y="580" style="font-size: 100px; font-weight: 900">Moka pot</text></svg>
<script>
scene3d(document.querySelector("#part canvas"), ({ THREE, scene, camera, renderer }) => {
  const key = new THREE.DirectionalLight("#fff6e8", 2.6).translateX(-5).translateY(8).translateZ(6)
  const rim = new THREE.DirectionalLight("#ffffff", 2).translateX(6).translateY(2).translateZ(-5)
  const ground = new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2).translate(0, -2.4, 0)
  const floor = new THREE.Mesh(ground, new THREE.ShadowMaterial({ color: "#20242c" }))
  renderer.shadowMap.enabled = key.castShadow = floor.receiveShadow = true
  Object.assign(key.shadow, { normalBias: 0.03 }).mapSize.set(2048, 2048)
  const solid = (color, geometry) => Object.assign(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color, roughness: 0.4, emissive: "#e9ebee", flatShading: geometry.parameters.segments === 8, side: 2 })),
    { castShadow: true, receiveShadow: true })
  // Outlines run from bottom to top as [radius, height]. Eight sides give a real moka pot its facets.
  const turned = (sides, ...line) => new THREE.LatheGeometry(line.map((p) => new THREE.Vector2(...p)), sides)
  const grip = new THREE.TorusGeometry(0.42, 0.09, 16, 40, 3.6).rotateZ(1.4).translate(-0.85, 0.85, 0)
  const leads = document.querySelector("#part svg"), point = new THREE.Vector3()
  // Name, height when closed, height when open, where its line starts, then its pieces.
  const parts = [["Jug", -1.25, 0.6, [0.76, 0.8], solid("#15181d", grip), solid("#c3c8d0", turned(8, [0, 0],
    [0.62, 0], [0.66, 0.05], [0.8, 1.35], [0.8, 1.42], [0.2, 1.6], [0.16, 1.8], [0, 1.85]))],
  ["Filter", -1.3, 0.25, [0.6, 0.04], solid("#ff6a2b", turned(72, [0, 0], [0.6, 0], [0.6, 0.08], [0, 0.08]))],
  ["Funnel", -1.3, -0.15, [0.55, -0.12], solid("#8d939e", turned(72, [0.09, -0.9], [0.09, -0.3], [0.6, 0]))],
  ["Boiler", -2.4, -2.4, [0.8, 0.5], solid("#c3c8d0", turned(8, [0, 0], [0.9, 0], [0.66, 1.1], [0.6, 1.1]))],
  ].map(([name, closed, open, start, ...pieces]) => {
    leads.insertAdjacentHTML("beforeend", `<g><path stroke="#15181d" stroke-width="4" fill="#ff6a2b"/>
      <text x="1420" y="20">${name}</text></g>`)
    return { group: new THREE.Group().add(...pieces), closed, open, start, lead: leads.lastChild }
  })
  scene.add(key, rim, floor, new THREE.HemisphereLight("#fff", "#c4c9d2", 1.9), ...parts.map((p) => p.group))
  const clamp = (n) => Math.min(1, Math.max(0, n))
  return (time) => {
    const apart = anime.eases.inOutQuint(clamp((time - 0.5) / 1.1)), turn = (time - 1.6) / 0.4
    floor.material.opacity = 0.3 - 0.15 * apart
    camera.position.set(0, 1.5 + apart, 8.5 + apart * 4)
    camera.lookAt(0, apart - 1, 0)
    camera.updateMatrixWorld()
    parts.forEach(({ group, closed, open, start, lead }, i) => {
      group.position.y = closed + (open - closed) * apart
      group.rotation.y = 0.4 + time * 0.35
      // The other parts pale towards the backdrop while this one is named.
      const pale = clamp(Math.min(turn, 4.5 - turn) * 4) * clamp(Math.abs(turn - i - 0.5) * 4 - 1.5)
      for (const mesh of group.children) mesh.material.emissiveIntensity = pale * 0.22
      point.set(start[0], group.position.y + start[1], 0).project(camera)
      lead.setAttribute("transform", `translate(0 ${540 - point.y * 540})`)
      lead.firstChild.setAttribute("d", `M1390 0H${970 + point.x * 960}a10 10 0 1 0 -20 0a10 10 0 1 0 20 0`)
      lead.style.clipPath = `inset(-20px ${100 - 100 * clamp(turn - i)}% -20px -20px)`
    })
  }
}, { start: 0, fov: 26 })
</script>
