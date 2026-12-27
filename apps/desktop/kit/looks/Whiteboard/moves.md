do: Strokes draw one after another in a natural order, 0.25 to 0.5s each.
do: Words are wiped on from left to right, few and big.
do: Circle the important thing in red after it is said, never before.
do: Marker is 9 to 11px, see-through (multiply), bent 2 to 4px by a filter.
do: Work from left to right. Leave a third of the board free.
do: To change scene, sweep an eraser block across the board.
never: Things that pop, fade or slide. No red before the point is made.
check: Early frames have a half-drawn sketch. The red circle is there only late.
bg: #fbfcfd
ink: #22252b
accent: #dc3b34
font: Nunito

<style>
#part { background: linear-gradient(115deg, #0000 30%, #dfe8f388 42%, #0000 55%), #fbfcfd; }
#part .edge { position: absolute; inset: 0; box-shadow: inset 0 0 0 24px #c9ced6, inset 0 0 0 28px #a9b0ba; }
#part .ink, #part .ink svg { position: absolute; inset: 0; width: 1920px; height: 1080px; }
#part .ink { filter: url(#part-hand); }
#part .ink path { fill: none; stroke: #22252b; stroke-width: 10; stroke-linecap: round;
  stroke-linejoin: round; opacity: .88; mix-blend-mode: multiply; }
#part .ink p { position: absolute; margin: 0; white-space: nowrap; font: 700 76px/1 Nunito; color: #22252b; }
#part .ink .blue { color: #1e63d0; stroke: #1e63d0; }
#part .ink .red { stroke: #dc3b34; }
</style>
<svg width="0" height="0"><filter id="part-hand" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency=".013" numOctaves="2" seed="6" />
  <feDisplacementMap in="SourceGraphic" scale="12" /></filter></svg>
<div class="edge"></div>
<div class="ink">
  <svg></svg>
  <p class="title" style="left:150px;top:130px;font-size:120px">What is a fair price?</p>
  <p class="w1" style="left:350px;top:350px">buyers</p>
  <p class="w2 blue" style="left:1040px;top:360px">sellers</p>
  <p class="w3" style="left:1110px;top:590px">They meet here</p>
</div>
<script>
const sheet = document.querySelector("#part .ink svg"), wipe = (right) => `inset(-20% ${right}% -20% 0%)`
const write = (what, start, duration, done = 0) => tl.add("#part " + what,
  { clipPath: [wipe(100 - done), wipe(-5)], duration, ease: "inOutSine" }, at + start)
// Each M starts a new stroke, and strokes follow one another like a hand's.
// `done` is the share already drawn, so the first frame is under way.
const draw = (colour, d, start, duration, done = 0) => d.split(/(?=M)/).forEach((stroke, i, all) => {
  sheet.insertAdjacentHTML("beforeend", `<path class="${colour}" d="${stroke}" />`)
  tl.add(svg.createDrawable(sheet.lastChild), { draw: [`0 ${i ? 0 : done}`, "0 1"], ease: "inOutSine",
    duration: duration / all.length }, at + start + (i * duration) / all.length)
})
write(".title", 0, 500, 50)
draw("", "M206 310L200 912M184 896H1130M1096 866L1132 896L1096 928", 350, 750)
draw("", "M280 380C420 640 700 780 1040 810", 1100, 350), write(".w1", 1400, 200)
draw("blue", "M290 820C560 790 850 640 1010 370", 1550, 350), write(".w2", 1850, 200)
draw("blue", "M800 856L838 800M860 856L902 794M920 856L966 806M980 856L1024 816", 1950, 350)
write(".w3", 2250, 400), draw("red", "M1090 612C1000 570 880 590 812 662M812 606L808 666L866 662", 2600, 300)
draw("red", "M668 618C530 612 510 792 652 792C800 792 806 610 640 614", 2850, 400)
</script>
