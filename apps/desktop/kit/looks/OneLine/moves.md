do: One path draws everything and never lifts. Animate the length of that path.
do: A dot sits on the tip in every frame. It is the only accent colour.
do: The camera follows the tip sideways to the next object. Never cut.
do: Steady walking pace, slower in tight turns. Rest 0.5s after each object.
do: One weight, 7 to 9px, round ends. Few, loose turns for each object.
do: Small, calm sentences appear where the line has just been.
never: A second line, a lifted pen, a cut, fills that fade in, extra elements.
check: The line is unbroken, the dot is at its tip and the view has moved along.
bg: #fffdf7
ink: #17181c
accent: #ff5a3c
font: Outfit

<style>
#part { background: #fffdf7; }
#part .world, #part svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
#part path { fill: none; stroke: #17181c; stroke-width: 8; stroke-linecap: round; stroke-linejoin: round; }
#part .tip { fill: #ff5a3c; }
#part p { position: absolute; top: 250px; margin: 0; white-space: nowrap; color: #17181c;
  font: 700 96px/1.08 Outfit; letter-spacing: -.03em; }
</style>
<div class="world">
  <svg viewBox="0 0 1920 1080"><path /><circle class="tip" r="17" /></svg>
  <p style="left:130px">Set out<br />early.</p>
  <p style="left:1570px">Look for<br />the light.</p></div>
<script>
// Each leg starts where the last one ended, so together they are one path.
const legs = [
  `M-40 800H880C930 780 960 720 970 660H690V230C830 330 910 460 930 600H690V660H410C420 720 450 780 500 800
   C600 860 780 860 900 800`,
  `q90-60 180 0t180 0 180 0 180 0 180 0C1890 860 2050 700 2200 700L2235 340H2200V305H2250
   V215L2300 165L2350 215V305H2400V340H2235H2365L2400 700C2510 700 2520 800 2600 800`,
]
const line = document.querySelector("#part path"), tip = document.querySelector("#part .tip")
const world = document.querySelector("#part .world")
const ends = legs.map((_, i) => {
  line.setAttribute("d", legs.slice(0, i + 1).join(" "))
  return line.getTotalLength()
})
const long = ends.at(-1), gap = 6, spots = []
for (let l = 0, far = 0; l <= long; l += gap) {
  const { x, y } = line.getPointAtLength(l), a = spots.at(-1), b = spots.at(-2)
  let turn = b ? Math.abs(Math.atan2(y - a.y, x - a.x) - Math.atan2(a.y - b.y, a.x - b.x)) : 0
  turn = Math.min(turn, 2 * Math.PI - turn)
  // Turning costs time, so the pen slows down in tight corners.
  spots.push({ x, y, far: (far = Math.max(far, x)), time: (a?.time ?? 0) + 1 + turn * 5 })
}
// The camera takes the mean of the way around the tip, so it glides.
const view = (i) => {
  const near = spots.slice(Math.max(0, i - 80), i + 80)
  return Math.max(0, near.reduce((sum, spot) => sum + spot.far, 0) / near.length - 1180)
}
const timeAt = (length) => spots[Math.min(spots.length - 1, Math.round(length / gap))].time
const pen = { time: timeAt(ends[0] * 0.55) }
const show = () => {
  const i = Math.max(0, spots.findIndex((spot) => spot.time >= pen.time - 1e-6)), { x, y } = spots[i]
  line.style.strokeDasharray = `${i * gap} ${long}`
  tip.setAttribute("cx", x), tip.setAttribute("cy", y)
  world.style.transform = `translateX(${-view(i)}px)`
}
const walk = (leg, start, duration, from = timeAt(ends[leg - 1])) => tl.add(pen,
  { time: [from, timeAt(ends[leg])], duration, ease: "inOutSine",
    onUpdate: show, onRender: show }, at + start)
walk(0, 0, 900, pen.time), walk(1, 1400, 1500)
tl.add("#part p", { clipPath: ["inset(0% 100% -10% 0%)", "inset(0% -5% -10% 0%)"], duration: 600,
  ease: "inOutSine", delay: stagger(1500) }, at + 800)
show()
</script>
