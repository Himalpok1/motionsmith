do: The route draws itself. A traveller sits at its tip the whole way.
do: Camera starts close on the first stop and pulls out along the journey.
do: Line, traveller and camera share one time and one easing. Never apart.
do: A stop pops up when the traveller gets there. Pause at each stop.
do: Paint land once: tint bands, contours, light from the upper left.
do: One steady walking pace. End with the whole route in view.
never: Invented places or distances, or the route's red on anything else.
check: Early stills are zoomed in more. The line always ends at the traveller.
bg: #dfe6cd
ink: #23302a
accent: #e2431e
font: Inter

<style>
#part .map { position: absolute; left: 0; top: 0; width: 2400px; height: 1350px; transform-origin: 0 0; }
#part .map > * { position: absolute; inset: 0; }
#part .route { fill: none; stroke: #fffaf0; stroke-width: 24; stroke-linecap: round; }
#part .red { stroke: #e2431e; stroke-width: 13; }
#part text { font: 700 62px Inter; letter-spacing: -.02em; fill: #23302a; stroke: #fffaf0; stroke-width: 13;
  paint-order: stroke; stroke-linejoin: round; }
#part .title { position: absolute; left: 0; top: 0; padding: 72px 72px 56px 100px; background: #23302a;
  color: #fffaf0; font: 700 112px/1 Inter; letter-spacing: -.05em; }
</style>
<div class="map"><canvas width="2400" height="1350"></canvas><svg viewBox="0 0 2400 1350">
  <g class="route"><path d="M560 1010C760 1150 900 1000 1010 860S1250 800 1420 900 1760 760 1900 440" />
  <path class="red" d="M560 1010C760 1150 900 1000 1010 860S1250 800 1420 900 1760 760 1900 440" /></g>
  <g class="stops"></g><g class="walker"><circle r="29" fill="#fffaf0" /><circle r="18" fill="#e2431e" /></g>
</svg></div><div class="title">Out to<br />the ridge</div>
<script>
// Land is one height function: x, y, width and height of each hill or hollow.
const hills = [[1960, 360, 470, .8], [900, 420, 400, .5], [1440, 1130, 420, .45], [330, 1150, 300, -.35]]
const height = (x, y) => hills.reduce((sum, [cx, cy, w, h]) =>
  sum + h * Math.exp(-(((x - cx) / w) ** 2) - ((y - cy) / w / .8) ** 2),
  .24 + .03 * Math.sin(x / 90 + y / 140) + .022 * Math.sin(x / 55 - y / 63))
const tints = "8fc3cf cfdfb4 dce5b6 ebe6b4 ecd79a e2bd7d d19f67 bd8460 e9dccb fbf6ee".split(" ")
  .map((hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)))
const get = (what) => document.querySelector("#part " + what)
const ink = get("canvas").getContext("2d"), image = ink.createImageData(2400, 1350)
for (let y = 0, n = 0; y < 1350; y++) for (let x = 0; x < 2400; x++, n += 4) {
  const h = height(x, y), dx = height(x + 1, y) - h, dy = height(x, y + 1) - h
  const light = 1 + utils.clamp((dx + dy) * 60, -.2, .12), level = h * 40, band = Math.round(level)
  // Lines keep one width on any slope. Every fourth is heavier.
  const heavy = band % 4 === 0, near = Math.abs(level - band) / (Math.hypot(dx, dy) * 40 + 1e-6)
  const line = h < .175 ? 0 : utils.clamp((heavy ? 2.2 : 1.4) - near, 0, 1) * (heavy ? .5 : .22)
  const tint = tints[utils.clamp(Math.floor(h * 10 - .75), 0, 9)]
  image.data.set([0, 1, 2].map((c) => tint[c] * light * (1 - line) + [92, 62, 40][c] * line).concat(255), n)
}
ink.putImageData(image, 0, 0)
const route = get(".red"), long = route.getTotalLength(), walk = { done: .1 }
const place = () => {
  const p = route.getPointAtLength(walk.done * long), zoom = 1.35 - .55 * walk.done
  const pan = (spot, size, land) => utils.clamp(size / 2 - spot * zoom, size - land * zoom, 0)
  get(".route").style.strokeDasharray = `${walk.done * long} ${long}`
  get(".walker").setAttribute("transform", `translate(${p.x} ${p.y})`)
  get(".map").style.transform = `translate(${pan(p.x, 1920, 2400)}px,${pan(p.y, 1080, 1350)}px)scale(${zoom})`
}
place()
const stops = [[0, "Camp", 0], [.52, "Old oak", 1150], [1, "Ridge", 2750]]
get(".stops").innerHTML = stops.map(([far, name]) => {
  const p = route.getPointAtLength(far * long)
  return `<g transform="translate(${p.x} ${p.y})"><g class="stop"><circle r="27" fill="#fffaf0" />
    <circle r="16" fill="#23302a" /><text x="24" y="-44">${name}</text></g></g>`
}).join("")
for (const [done, duration, start] of [[.52, 1200, 0], [1, 1350, 1450]])
  tl.add(walk, { done, duration, ease: "linear", onUpdate: place, onRender: place }, at + start)
tl.add("#part .stop", { scale: (_, i) => [i ? 0 : 1, 1], duration: 350, ease: "outBack",
  delay: (_, i) => stops[i][2] }, at)
</script>
