do: Words are wiped on from left to right, about 0.4s a word, like writing.
do: Lines draw in the order a person would, 0.6 to 0.9s for each part.
do: Underline or circle the answer last.
do: Put all chalk in one layer with a filter that bends lines and eats holes.
do: Each pastel means one thing, the same in the words and the drawing.
do: To change scene, wipe a soft smudge across the board.
never: Fades, bounces, floating, flat fills. Shade with loose hatching.
check: A word or line is half done early on. Chalk is grainy. A ledge below.
bg: #27382f
ink: #f4f1e6
accent: #ffe27a
font: Nunito

<style>
#part { background: radial-gradient(38% 30% at 30% 62%, #ffffff12, #fff0),
  radial-gradient(44% 40% at 74% 38%, #ffffff10, #fff0), #27382f; }
#part .ledge { position: absolute; inset: auto 0 0; height: 44px; border-top: 8px solid #5b3d20;
  background: linear-gradient(#a87a4c, #7d5630); }
#part .chalk, #part .chalk svg { position: absolute; inset: 0; width: 1920px; height: 1080px; }
#part .chalk { filter: url(#part-chalk); }
#part path { fill: none; stroke: #f4f1e6; stroke-width: 8; stroke-linecap: round; stroke-linejoin: round; }
#part p { position: absolute; left: 130px; margin: 0; font: 700 150px/1 Nunito; color: #f4f1e6; }
#part .chalk .heat { color: #ffe27a; stroke: #ffe27a; }
#part .chalk .water { color: #8fd3ff; stroke: #8fd3ff; }
</style>
<svg width="0" height="0"><filter id="part-chalk" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency=".024" numOctaves="2" seed="4" result="wave" />
  <feDisplacementMap in="SourceGraphic" in2="wave" scale="11" result="hand" />
  <feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="9" />
  <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -9 5.6" result="holes" />
  <feComposite in="hand" in2="holes" operator="in" /></filter></svg>
<div class="chalk">
  <p class="w1" style="top:130px"><span class="heat">Sun</span> lifts</p>
  <p class="w2" style="top:290px">the <span class="water">water.</span></p>
  <p class="w3" style="top:520px">Clouds</p>
  <p class="w4" style="top:680px">return it.</p>
  <p class="w5 water" style="left:1630px;top:570px;font-size:64px">rain</p>
  <svg></svg>
</div>
<div class="ledge"></div>
<script>
const sheet = document.querySelector("#part .chalk svg"), wipe = (right) => `inset(-20% ${right}% -20% 0%)`
const write = (what, start, words, done = 0) => tl.add("#part " + what,
  { clipPath: [wipe(100 - done), wipe(-5)], duration: words * 400, ease: "inOutSine" }, at + start)
// Each M starts a new stroke, and strokes follow one another like a hand's.
// `done` is the share already drawn, so the first frame is under way.
const draw = (colour, d, start, duration, done = 0) => d.split(/(?=M)/).forEach((stroke, i, all) => {
  sheet.insertAdjacentHTML("beforeend", `<path class="${colour}" d="${stroke}" />`)
  tl.add(svg.createDrawable(sheet.lastChild), { draw: [`0 ${i ? 0 : done}`, "0 1"], ease: "inOutSine",
    duration: duration / all.length }, at + start + (i * duration) / all.length)
})
write(".w1", 0, 2, 45), draw("heat", "M1240 230a75 75 0 1 1-1-1", 0, 600, 0.45)
draw("heat", "M1165 105V60M1078 143L1046 111M1040 230H995M1078 317L1046 349", 600, 400)
write(".w2", 700, 2), draw("water", "M1000 830q45-45 90 0t90 0 90 0 90 0 90 0 90 0 90 0 90 0", 700, 600)
draw("water", "M1030 940l70-70M1130 950l80-80M1240 940l70-70M1340 950l80-80M1450 940l70-70", 1000, 600)
draw("water", "M1130 750V480M1096 520L1130 480L1164 520M1250 750V480M1216 520L1250 480L1284 520", 1300, 700)
write(".w3", 1500, 1)
draw("", "M1400 440C1310 440 1310 330 1400 330C1410 220 1560 210 1590 300C1680 270 1720 440 1620 440Z",
  1500, 700)
draw("water", "M1420 500l-30 80M1500 500l-30 80M1580 500l-30 80M1400 640l-30 80M1480 640l-30 80", 2100, 600)
write(".w4", 1900, 2), write(".w5", 2400, 1), draw("heat", "M136 868Q300 846 460 858T770 846", 2700, 400)
</script>
