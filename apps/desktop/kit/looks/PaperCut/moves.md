do: Move on twos: 12 jumps a second, never smooth. Use a stepped ease.
do: Each layer slides in whole from its own edge, off frame, one by one.
do: A piece lands crooked and settles turned by 1 to 3 degrees.
do: Stack 4 to 6 flat layers. Higher ones cast a longer soft shadow, one way.
do: Cut uneven polygons with a thin lighter edge. Put type on paper pieces.
do: When the camera moves, near layers move more than far ones.
never: Fades, blur, smooth glides, perfect circles, or type without paper.
check: Frames 0.04s apart are often the same. Every layer has a shadow.
bg: #fbf0dc
ink: #1d2f4f
accent: #f0714f
font: Nunito

<style>
#part { background: #fbf0dc; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#part .layer { filter: drop-shadow(0 var(--high) var(--high) #1d2f4f70); }
#part path { stroke-width: 5; }
#part .piece, #part .piece * { transform-box: fill-box; transform-origin: 50% 50%; }
#part text { font: 900 178px Nunito; fill: #1d2f4f; text-anchor: middle; }
</style>
<svg viewBox="0 0 1920 1080">
  <g class="layer" style="--high: 8px"><path class="piece" id="part-sun" fill="#f2b233" stroke="#ffd97a"
    d="M1190 130L1400 70 1610 120 1740 290 1755 500 1650 690 1440 760 1220 700 1100 540 1090 310Z" /></g>
  <g class="layer" style="--high: 13px"><path class="piece" id="part-hill" fill="#1f7a78" stroke="#4aa8a3"
    d="M-90 210L250 130 610 190 985 120 1040 420 985 760 1050 1100H-90Z" /></g>
  <g class="layer" style="--high: 13px" fill="#1f7a78" stroke="#4aa8a3">
    <path class="piece leaf" d="M1420 670L1250 540 1165 330 1330 400 1450 560Z" />
    <path class="piece leaf" d="M1390 670L1360 390 1455 160 1540 380 1480 670Z" />
    <path class="piece leaf" d="M1440 670L1520 490 1710 320 1690 540 1560 670Z" /></g>
  <g class="layer" style="--high: 18px"><path class="piece" id="part-table" fill="#1d2f4f" stroke="#3a5280"
    d="M-90 880L400 850 900 895 1400 850 2060 885V1220H-90Z" /></g>
  <g class="layer" style="--high: 22px"><path class="piece" id="part-pot" fill="#f0714f" stroke="#ff9a7c"
    d="M1235 640L1645 628 1630 718 1592 724 1545 940 1330 946 1285 730 1248 724Z" /></g>
  <g class="layer" id="part-word" style="--high: 26px"></g>
</svg>
<script>
document.querySelector("#part-word").innerHTML = [..."GROW"].map((letter, i) =>
  `<g transform="translate(${105 + i * 225} ${i % 2 ? 400 : 360})"><g class="piece"><path fill="#fff8ea"
  stroke="#fff" d="M4 12L206 0 198 262 0 250Z"/><text x="103" y="193">${letter}</text></g></g>`).join("")
// Everything is counted in ticks, 12 a second. The ease holds each pose for one tick.
const tick = 1000 / 12
const twos = (ticks, ease = eases.out(3)) => (t) => ease(Math.floor(t * ticks) / ticks)
const slide = (what, x, y, turn, start, ticks = 9) =>
  tl.add("#part " + what, { translateX: [x, 0], translateY: [y, 0], rotate: [turn * 5, turn],
    duration: ticks * tick, ease: twos(ticks) }, at + start * tick)
slide("#part-sun", 0, -420, -2, 0)
slide("#part-hill", -620, 0, 1, 0)
slide("#part-table", 0, 200, -1, 1)
slide("#part-pot", 800, 0, 1.5, 4)
document.querySelectorAll("#part .leaf").forEach((leaf, i) => {
  leaf.id = "part-leaf" + i
  slide("#part-leaf" + i, 0, -900, [-2, 1, 3][i], 7 + i * 2)
})
document.querySelectorAll("#part-word .piece").forEach((piece, i) => {
  piece.id = "part-letter" + i
  slide("#part-letter" + i, 0, -800, i % 2 ? 2 : -3, 11 + i * 2)
})
// A slow camera move. Near layers travel further.
tl.add("#part .layer", { translateX: (_, i) => -7 * (i + 1), duration: 46 * tick,
  ease: twos(46, (t) => t) }, at)
</script>
