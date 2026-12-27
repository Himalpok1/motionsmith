do: Move only along the three axes: down-right, down-left, straight up.
do: Blocks grow out of the ground: walls stretch while the roof rides up.
do: Start blocks 60 to 150ms apart. The first is half up in frame one.
do: Then one object travels through the scene and shows the order of steps.
do: Every object has three tones: light top, middle left, dark right.
do: For the next step, slide the whole world along an axis.
never: Perspective, gradients, outlines, pop-ins, or text tilted on a wall.
check: Half-grown walls already carry a roof. Later one object has moved on.
bg: #cdeee0
ink: #1f2352
accent: #f26d50
font: Outfit

<style>
#part { background: #cdeee0; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#part .wall { transform-box: fill-box; transform-origin: 50% 100%; }
#part h1 { position: absolute; left: 1190px; top: 110px; margin: 0; font: 900 140px/.98 Outfit;
  letter-spacing: -.035em; color: #1f2352; }
</style>
<svg viewBox="0 0 1920 1080"><g id="part-world" transform="translate(510 236)"></g></svg>
<h1>Mill to<br>table</h1>
<script>
// One projection for everything: x runs down-right, y runs down-left, z is up.
const U = 91, C = 0.866, world = document.querySelector("#part-world")
const spot = (x, y, z = 0) => [(x - y) * C * U, (x + y) * 0.5 * U - z * U]
const draw = (html) => world.insertAdjacentHTML("beforeend", html)
const flat = (x, y, z, w, d, fill) => `<rect transform="matrix(${C} .5 ${-C} .5 ${spot(x, y, z)})"
  width="${w * U}" height="${d * U}" fill="${fill}"/>`
// Tones are top, left and right. Draw boxes from back to front.
const box = (id, x, y, w, d, h, [top, left, right], panes = 0) => {
  const side = (corner, slope, wide, fill) => {
    let html = `<rect class="wall" y="${-h * U}" width="${wide * U}" height="${h * U}" fill="${fill}"/>`
    for (let i = 0; i < panes; i++)
      html += `<rect class="pane" x="${28 + i * 65}" y="${36 - h * U}" width="40" height="40" fill="#ffd"/>`
    return `<g transform="matrix(${C} ${slope} 0 1 ${corner})">${html}</g>`
  }
  draw(`<g id="part-${id}">${side(spot(x, y + d), 0.5, w, left)}${side(spot(x + w, y + d), -0.5, d, right)}
    <g class="roof">${flat(x, y, h, w, d, top)}</g></g>`)
}
const grow = (id, h, start, from = 0) => {
  const how = { duration: 700, ease: "outQuart" }
  tl.add(`#part-${id} .wall`, { scaleY: [from, 1], ...how }, at + start)
    .add(`#part-${id} .roof`, { translateY: [(1 - from) * h * U, 0], ...how }, at + start)
}
box("ground", 0, 0, 12, 5, 0.3, ["#f4fbf6", "#a9d3c2", "#93c2b0"])
document.querySelector("#part-ground").setAttribute("transform", `translate(0 ${0.3 * U})`)
draw(flat(0, 3.45, 0, 12, 1.2, "#b9dccd"))
const yellow = ["#ffdc7a", "#f5b93a", "#d39721"], coral = ["#ff9a7f", "#f26d50", "#cf5038"]
const blue = ["#7d86ff", "#4b52e0", "#363cb4"]
const stops = [["mill", 2.3, yellow], ["bakery", 1.7, coral], ["shop", 1.2, blue]]
stops.forEach(([id, h, tones], i) => {
  box(id, 0.7 + i * 3.9, 0.5, 2.4, 2.4, h, tones, 3)
  grow(id, h, i * 150, i ? 0.1 : 0.45)
})
draw(`<g id="part-sack">${flat(1.55, 3.75, 0, 0.95, 0.8, "#86b3a2")}</g>`)
box("load", 1.4, 3.6, 0.85, 0.85, 0.8, yellow)
document.querySelector("#part-sack").append(document.querySelector("#part-load"))
// The sack stops at each door, and the lights go on there.
stops.forEach(([id], i) => {
  const [translateX, translateY] = spot(i * 3.9, 0), arrive = at + 500 + i * 850
  if (i) tl.add("#part-sack", { translateX, translateY, duration: 650, ease: "inOutQuad" }, arrive - 650)
  tl.add(`#part-${id} .pane`, { opacity: [0, 1], duration: 100, ease: "linear" }, arrive)
})
</script>
