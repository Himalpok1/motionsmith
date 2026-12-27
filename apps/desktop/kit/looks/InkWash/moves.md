do: Paint a stroke in one breath, 0.8 to 1.4s, fast at first, slower at the end.
do: Strokes vary in width and end dry and broken. A turbulence filter does it.
do: Distant hills bleed upward out of the mist and fade to nothing at the foot.
do: Put the weight in one corner and leave the opposite one empty.
do: Press the one red seal last. Then hold still for 1.5s or more.
do: Scenes are slow. No cuts faster than 3 seconds.
never: Centred or full frames, any colour but ink, paper and one red seal.
check: Early on a stroke is half painted. The seal is missing until the end.
bg: #f1ece0
ink: #1a1a1c
accent: #c23a2b
font: EB Garamond

<style>
#part { background: #f1ece0; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#part .hill { fill: url(#part-mist); }
#part .brush path { stroke: #1a1a1c; stroke-linecap: round; }
#part h1 { position: absolute; left: 150px; top: 700px; margin: 0; font: 400 150px/1 "EB Garamond";
  letter-spacing: .02em; color: #1a1a1c; }
#part .seal { position: absolute; left: 160px; top: 890px; width: 78px; height: 78px; border-radius: 9px;
  background: linear-gradient(#f1ece0, #f1ece0) 50% / 6px 46px no-repeat,
    linear-gradient(#f1ece0, #f1ece0) 50% / 46px 6px no-repeat, #c23a2b; }
</style>
<svg viewBox="0 0 1920 1080">
  <linearGradient id="part-mist" x2="0" y2="1"><stop stop-color="#1a1a1c" stop-opacity=".32" />
    <stop offset="1" stop-color="#1a1a1c" stop-opacity="0" /></linearGradient>
  <filter id="part-wash" x="-10%" y="-20%" width="120%" height="140%">
    <feTurbulence type="fractalNoise" baseFrequency=".008" numOctaves="5" seed="12" />
    <feDisplacementMap in="SourceGraphic" scale="80" /><feGaussianBlur stdDeviation="2" /></filter>
  <filter id="part-dry" filterUnits="userSpaceOnUse" x="-90" y="-150" width="800" height="300">
    <feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="3" seed="5" result="n" />
    <feDisplacementMap in="SourceGraphic" in2="n" scale="17" result="a" />
    <feTurbulence type="fractalNoise" baseFrequency=".006 .12" numOctaves="2" seed="21" />
    <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 4.6" result="h" />
    <feComposite in="a" in2="h" operator="in" /></filter>
  <g filter="url(#part-wash)"><path class="hill"
    d="M1080 960L1240 700L1320 760L1460 580L1640 760L1760 680L2020 960Z" /></g>
  <g class="brush"></g>
</svg>
<h1>bend, then rise</h1><div class="seal"></div>
<script>
const paper = document.querySelector("#part .brush"), space = paper.namespaceURI
// A stroke is many short lines along x, as the dry streaks are. `press` gives its width.
const paint = (x, y, angle, length, bend, press, start, duration, done = 0) => {
  const stroke = paper.appendChild(document.createElementNS(space, "g")), count = 50
  stroke.setAttribute("transform", `translate(${x} ${y}) rotate(${angle})`)
  stroke.setAttribute("filter", "url(#part-dry)")
  const spot = (i) => `${(length * i) / count},${bend * Math.sin((Math.PI * i) / count)}`
  stroke.innerHTML = Array.from({ length: count }, (_, i) =>
    `<path d="M${spot(i)}L${spot(i + 1)}" stroke-width="${press(i / count)}" />`).join("")
  // Fast at the start and slower at the end, like outCubic.
  const when = (_, i) => duration * (1 - Math.cbrt(1 - i / count)) - done * duration
  tl.add([...stroke.children].filter((_, i) => when(_, i) >= 0), { opacity: [0, 1], duration: 1,
    delay: (_, i, all) => when(_, i + count - all.length) }, at + start)
}
const stalk = (t) => 50 - 26 * Math.sin(Math.PI * t) ** 0.5, thin = (t) => stalk(t) * 0.6
const leaf = (t) => 58 * Math.sin(Math.PI * t ** 0.7) + 5
paint(1590, 1130, -91, 400, 6, stalk, 0, 900, 0.3), paint(1578, 710, -93, 380, 6, stalk, 250, 900)
paint(1552, 312, -96, 380, 6, stalk, 600, 900)
paint(1790, 1130, -88, 560, 8, thin, 700, 1000), paint(1812, 552, -92, 600, 8, thin, 1000, 1000)
paint(1540, 330, 152, 330, -26, leaf, 1200, 800), paint(1545, 335, 122, 360, -22, leaf, 1400, 800)
paint(1560, 720, 160, 300, -24, leaf, 1600, 800)
tl.add("#part .hill", { y: [280, 0], opacity: [0.2, 1], duration: 1800, ease: "outQuart" }, at)
tl.add("#part h1", { clipPath: ["inset(-10% 100% -20% 0%)", "inset(-10% -2% -20% 0%)"],
  duration: 1100, ease: "inOutSine" }, at + 1100)
tl.add("#part .seal", { scale: [1.6, 1], opacity: [0, 1], duration: 260, ease: "outQuart" }, at + 2350)
</script>
