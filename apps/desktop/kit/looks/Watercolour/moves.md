do: A wash soaks outward from a drop to its full shape in 1 to 1.6s, outQuart.
do: Light washes come first, dark ones last. They grow in place, never move.
do: Fine details are drawn at the end with a thin brush line.
do: Washes are 55 to 80% clear colour on multiply, so overlaps grow darker.
do: Bend every edge with a filter and add a darker rim. Grain is the paper.
do: To change scene, clean water floods the paper from one side.
never: Things that slide, spin or bounce. Crisp edges or a painted full frame.
check: Early washes are ragged blots, still growing. White paper all around.
bg: #fbf7ee
ink: #26424f
accent: #e2725b
font: EB Garamond

<style>
#part { background: #fbf7ee; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#part .wash { mix-blend-mode: multiply; }
#part .brush { fill: none; stroke: #26424f; stroke-width: 7; stroke-linecap: round; }
#part h1 { position: absolute; left: 130px; top: 390px; margin: 0; font: 700 170px/1 "EB Garamond";
  letter-spacing: -.02em; color: #26424f; }
#part .grain { mix-blend-mode: multiply; opacity: .5; }
</style>
<svg viewBox="0 0 1920 1080"><defs>
  <filter id="part-wet" x="-20%" y="-20%" width="140%" height="140%">
    <feTurbulence type="fractalNoise" baseFrequency=".008" numOctaves="5" seed="7" />
    <feDisplacementMap in="SourceGraphic" scale="55" result="a" />
    <feMorphology in="a" operator="erode" radius="7" /><feGaussianBlur stdDeviation="10" result="soft" />
    <feComposite in="a" in2="soft" operator="arithmetic" k2="1" k3="-.34" result="rim" />
    <feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="4" seed="3" />
    <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1.5 .22" result="pool" />
    <feComposite in="rim" in2="pool" operator="in" /></filter>
  <filter id="part-soak" x="-40%" y="-40%" width="180%" height="180%">
    <feTurbulence type="fractalNoise" baseFrequency=".014" numOctaves="3" seed="5" />
    <feDisplacementMap in="SourceGraphic" scale="100" /><feGaussianBlur stdDeviation="12" /></filter>
  <filter id="part-paper"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="3" seed="8" />
    <feColorMatrix values="0 0 0 0 .5  0 0 0 0 .45  0 0 0 0 .35  0 0 0 .5 -.16" /></filter></defs>
  <g class="washes"></g>
  <g class="brush"><path d="M1262 330Q1270 250 1320 196" /><path d="M1552 420Q1540 340 1496 286" />
    <path d="M1322 212Q1400 200 1470 150" /><path d="M1108 690Q1090 820 1180 886" /></g>
</svg>
<h1>Ripe pears</h1>
<svg class="grain"><rect width="100%" height="100%" filter="url(#part-paper)" /></svg>
<script>
const box = document.querySelector("#part .washes")
let count = 0
// The shape stays still. A ragged drop in its mask grows until all of it shows.
const wash = (d, colour, x, y, radius, start, from = 0) => {
  const id = "part-drop" + count++
  box.insertAdjacentHTML("beforeend", `
    <mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
    <circle cx="${x}" cy="${y}" r="0" fill="#fff" filter="url(#part-soak)" /></mask>
    <g class="wash" mask="url(#${id})"><path d="${d}" fill="${colour}" opacity=".8"
      filter="url(#part-wet)" /></g>`)
  tl.add(`#${id} circle`, { r: [from, radius], duration: 1500, ease: "outQuart" }, at + start)
}
const pear = `c90 0 100 110 120 200c20 90 110 130 110 240c0 130-110 180-230 180
  s-230-50-230-180c0-110 90-150 110-240c20-90 30-200 120-200z`
wash("M1262 310" + pear, "#f3a25f", 1262, 650, 480, 0, 210)
wash("M1552 400" + pear, "#e2725b", 1552, 720, 480, 350)
wash("M960 880Q1300 800 1800 870Q1700 990 1380 980T960 880z", "#5f8fb0", 1380, 900, 560, 700)
wash("M1322 212Q1400 90 1570 120Q1500 260 1322 212z", "#7fa38a", 1430, 170, 240, 1000)
tl.add("#part h1", { clipPath: ["inset(-10% 100% -20% 0%)", "inset(-10% -2% -20% 0%)"],
  duration: 1100, ease: "inOutSine" }, at + 500)
tl.add(svg.createDrawable("#part .brush path"), { draw: ["0 0", "0 1"], duration: 400,
  delay: stagger(200), ease: "inOutQuad" }, at + 1900)
</script>
