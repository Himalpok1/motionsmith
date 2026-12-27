do: Every line draws itself, at a steady speed. Nothing starts finished.
do: Draw in a builder's order: centre lines, outline, details, sizes.
do: Labels come last, each when its leader line reaches it.
do: To point at a part, draw over it again in yellow.
do: For the next view, pan along the same sheet. Don't cut.
never: Fades, bounces, filled shapes, or a drawing that slides in.
check: Lines are half drawn 0.5s into the scene. A title block is lower right.
bg: #0f3b7a
ink: #e9f2ff
accent: #ffd84d
font: JetBrains Mono

<style>
#part { background: 0 0 / 60px 60px linear-gradient(#ffffff12 2px, #0000 2px),
  0 0 / 60px 60px linear-gradient(90deg, #ffffff12 2px, #0000 2px), #0f3b7a; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: #e9f2ff; }
#part .axis { stroke-width: 2; opacity: .5; }
#part .edge { stroke-width: 6; }
#part .size { stroke-width: 2.5; }
#part .hot { stroke: #ffd84d; stroke-width: 9; }
#part text { fill: #e9f2ff; stroke: none; font: 400 34px "JetBrains Mono"; letter-spacing: .06em; }
</style>
<svg viewBox="0 0 1920 1080">
  <path class="axis" d="M960 120V960M420 540H1500" />
  <circle class="edge" cx="960" cy="540" r="300" />
  <circle class="edge" cx="960" cy="540" r="110" />
  <path class="size" d="M1172 328L1330 210H1500" />
  <circle class="hot" cx="960" cy="540" r="110" />
  <path class="edge" d="M1400 860H1820V980H1400Z" />
  <text x="1345" y="190">WHEEL</text>
  <text x="1430" y="934">SHEET 1 / HUB</text>
</svg>
<script>
// Each line grows at a steady speed. The first are under way in frame one.
const draw = (what, start, duration, gap = 0, from = "0 0") =>
  tl.add(svg.createDrawable("#part " + what),
    { draw: [from, "0 1"], duration, ease: "linear", delay: stagger(gap) }, at + start)
draw(".axis", 0, 400, 0, "0 .35")
draw(".edge", 200, 900, 300)
draw(".size", 1500, 400)
tl.add("#part text", { opacity: [0, 1], duration: 1, delay: stagger(200) }, at + 1900)
draw(".hot", 2300, 600)
</script>
