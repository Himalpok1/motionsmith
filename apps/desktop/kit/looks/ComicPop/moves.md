do: Every beat is a new panel. It slams in from its own edge in 0.2s.
do: Words and bursts scale to 116 percent and back within 0.25s.
do: Then everything stands still, as if printed. Nothing drifts.
do: On the biggest hits only, shake the panel for 0.3s in hard steps.
do: Speed lines point at the action. A sound word fills half its panel.
do: Black outlines of 12 to 14px, slanted panels, printed dots for shade.
never: Gradients, fades, slow moves, soft shadows, or more than 6 words.
check: At 0.5s one panel is in and still. Gutters are slanted and white.
bg: #fffdf5
ink: #111111
accent: #ff3324
font: Archivo Black

<style>
#part { background: #fffdf5; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#part .ink { stroke: #111; stroke-width: 13; stroke-linejoin: round; }
#part .hard { filter: drop-shadow(14px 16px 0 #111); }
#part .dots { fill: url(#part-dots); mask: url(#part-shade); }
#part .pop { transform-box: fill-box; transform-origin: 50% 50%; }
#part text { font: 400 74px "Archivo Black"; text-anchor: middle; }
#part .sound { font-size: 250px; letter-spacing: -.05em; stroke-width: 40; paint-order: stroke; }
</style>
<svg viewBox="0 0 1920 1080"><defs>
  <pattern id="part-dots" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <circle cx="15" cy="15" r="9" fill="#1114" /></pattern><linearGradient id="part-thin" x2="0" y2="1">
    <stop offset=".25" stop-color="#000" /><stop offset="1" stop-color="#fff" /></linearGradient>
  <mask id="part-shade"><rect width="1920" height="1080" fill="url(#part-thin)" /></mask>
  <clipPath id="part-edge"><path d="M40 40H1000L830 1040H40Z" /></clipPath></defs>
  <g class="one"><g clip-path="url(#part-edge)"><path fill="#ff5c8a" d="M0 0H1920V1080H0Z" />
    <path class="dots" d="M0 0H1920V1080H0Z" /><path id="part-speed" fill="#fffdf5" />
    <g class="hard"><g class="ink" transform="rotate(-32 460 560)">
      <g class="left"><path fill="#ffe14a" d="M150 490H430L460 530 420 560 455 595 430 630H150Z" />
        <path fill="#4cc3ff" d="M80 490H150V630H80Z" /></g>
      <g class="right"><path fill="#ffe14a" d="M430 490H690V630H430L455 595 420 560 460 530Z" />
        <path fill="#fffdf5" d="M690 490L850 560 690 630Z" />
        <path d="M796 536L850 560 796 584Z" /></g></g></g></g>
    <path class="ink" fill="none" d="M40 40H1000L830 1040H40Z" /></g><g class="two">
<path class="ink" fill="#4cc3ff" d="M1048 40H1880V1040H878Z"/><path class="dots" d="M1048 40H1880V1040H878Z"/>
    <g class="pop word"><path id="part-star" class="ink hard" fill="#ff3324" /><text class="ink hard sound"
      fill="#ffe14a" transform="translate(1400 480) rotate(-8) skewX(-8)">SNAP!</text></g>
    <g class="pop balloon"><path class="ink" fill="#fffdf5" d="M1420 770C1640 770 1800 800 1800 885S1640 1000
      1420 1000C1340 1000 1270 996 1210 986L1080 1030 1120 960C1060 940 1040 915 1040 885 1040 800 1200 770
      1420 770Z" /><text x="1420" y="912">My last one!</text></g></g>
</svg>
<script>
const ring = (n, draw) => Array.from({ length: n }, (_, i) => draw((i / n) * Math.PI * 2, i)).join(" ")
const on = (x, y, r, a, flat = 1) => `${x + Math.cos(a) * r} ${y + Math.sin(a) * r * flat}`
document.querySelector("#part-star").setAttribute("d", "M" + ring(30, (a, i) =>
  on(1410, 400, i % 2 ? 320 : i % 4 ? 400 : 460, a + 0.1, 0.76)) + "Z")
// Speed lines are wedges that point at the break and stop short of it.
document.querySelector("#part-speed").setAttribute("d", ring(26, (a, i) =>
  `M${on(460, 560, i % 2 ? 300 : 390, a)} ${on(460, 560, 1100, a - 0.05)} ${on(460, 560, 1100, a + 0.05)}Z`))
const add = (what, props, start) => tl.add("#part " + what, props, at + start)
const slam = (what, x, start) => add(what, { translateX: [x, 0], duration: 200, ease: "outQuart" }, start)
// A hit goes past its size once and then holds, like a printed page.
const pop = (what, start) => { add(what, { opacity: [0, 1], duration: 1 }, start)
  add(what, { scale: [{ from: 0.3, to: 1.16, duration: 130 }, { to: 1, duration: 110 }] }, start) }
const shake = (what, start) => add(what, { translateX: [0, 20, -16, 11, -6, 0],
  translateY: [0, -13, 12, -8, 4, 0], duration: 300, ease: steps(1) }, start)
slam(".one", -520, 0)
slam(".two", 1100, 550)
pop(".word", 850)
add(".left", { translateX: [0, -40], rotate: [0, 4], duration: 1 }, 850)
add(".right", { translateX: [0, 40], rotate: [0, 6], duration: 1 }, 850)
shake(".one", 850)
pop(".balloon", 1800)
</script>
