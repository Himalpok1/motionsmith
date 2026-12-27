do: Tubes draw themselves on, then flicker: 2 or 3 quick drops in 0.25s.
do: After that they stay lit with a slow pulse of 3 to 5%.
do: Build each tube from three copies: wide blur, colour, thin near-white core.
do: Strokes only, never filled. Two tube colours in a scene, one after another.
do: The camera drifts slowly, never shakes. A faint reflection on the floor.
do: Words are short, in hand-drawn strokes or outline text with a glow.
never: Filled shapes, a shaking camera, a third tube colour, a bright wall.
check: A tube is half drawn early. Cores are white, with a colour glow around.
bg: #07060d
ink: #ffffff
accent: #ff3d8b
font: Nunito

<style>
#part { background: #07060d; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible;
  background: radial-gradient(60% 60% at 50% 45%, #2a0f3d, #07060d 75%); }
#part path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
#part .halo { stroke-width: 34; filter: blur(24px); opacity: .75; }
#part .tube { stroke-width: 14; }
#part .core { stroke-width: 5; stroke: #fff; }
#part .pink { --glow: #ff3d8b; } #part .cyan { --glow: #35e6ff; }
#part .halo, #part .tube { stroke: var(--glow); }
#part .floor { opacity: .15; filter: blur(5px); }
</style>
<svg viewBox="80 0 1920 1080"><g class="camera">
  <g class="sign">
    <g class="pink"><path d="M600 800V540L360 250H840L600 540M450 800H750" /></g>
    <g class="cyan"><path d="M1010 420C920 420 920 640 1010 640S1100 420 1010 420M1180 640V420H1240
      C1320 420 1320 540 1240 540H1180M1500 420H1390V640H1500M1390 530H1480M1590 640V420L1720 640V420
      M600 300A46 46 0 1 0 601 300" /></g>
  </g>
</g></svg>
<script>
// Three copies of every stroke make a glass tube with a hot core. Each M starts
// its own tube: in one path with several, the later ones would fill in too early.
for (const path of document.querySelectorAll("#part path"))
  path.outerHTML = path.getAttribute("d").split(/(?=M)/).map((d) =>
    ["halo", "tube", "core"].map((layer) => `<path class="${layer}" d="${d}" />`).join("")).join("")
const sign = document.querySelector("#part .sign"), floor = sign.cloneNode(true)
floor.setAttribute("class", "floor")
floor.setAttribute("transform", "translate(0 1260) scale(1 -.5)")
sign.after(floor)
// `from` is the share already drawn. The pulse starts when the tube is steady.
const light = (colour, start, duration, from = 0) => {
  const tube = "#part ." + colour, lit = at + start + duration
  tl.add(svg.createDrawable(tube + " path"),
    { draw: ["0 " + from, "0 1"], duration, ease: "inOutQuad" }, at + start)
  tl.add(tube, { opacity: [1, 0.2, 1, 0.35, 1, 0.6, 1], duration: 250, ease: "linear" }, lit)
  tl.add(tube, { opacity: [1, 0.95, 1], duration: 1200, ease: "inOutSine", loop: 3 }, lit + 250)
}
light("pink", 0, 1100, 0.3), light("cyan", 1000, 1100)
tl.add("#part .camera", { scale: [1, 1.05], duration: 4000, ease: "linear" }, at)
</script>
