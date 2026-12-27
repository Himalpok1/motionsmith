do: Rings unwind from a point at different speeds and directions.
do: After that the rings keep turning slowly. They never stop.
do: A line runs out from the subject first. Then its readout types on.
do: Numbers count up to their value. One reading is amber, all else is cyan.
do: One bright scanning plane passes over the subject, once.
do: The light has a soft glow and faint scan lines. The background has none.
never: Made-up code or false labels. A second hue. More than one flicker.
check: Rings sit at new angles in each still. One still has numbers part way.
bg: #050d16
ink: #9defff
accent: #ffb545
font: JetBrains Mono

<style>
#part { background: #050d16; color: #9defff; font: 700 38px/1.3 "JetBrains Mono"; }
#part svg { position: absolute; inset: 0; fill: none; stroke: #58e6ff; stroke-width: 3;
  filter: drop-shadow(0 0 10px #58e6ffb0); mask: repeating-linear-gradient(#000 0 4px, #000a 4px 7px); }
#part svg * { transform-origin: 960px 540px; }
#part .plane { opacity: 0; stroke: #eaffff; stroke-width: 5; }
#part .read { position: absolute; white-space: nowrap; }
#part .read b { display: block; font: 700 110px/1 Inter; letter-spacing: -.04em; color: #fff; }
#part .hot b { color: #ffb545; }
</style>
<svg viewBox="0 0 1920 1080">
  <g class="subject"><circle cx="960" cy="480" r="92" /><ellipse cx="960" cy="480" rx="92" ry="26" />
    <circle cx="824" cy="585" r="56" /><circle cx="1096" cy="585" r="56" />
    <path d="M887 536L868 550M1033 536L1052 550" stroke-width="9" /></g>
  <path class="plane" d="M760 540H1160" />
  <path class="part-lead" d="M960 480L1230 215H1400" stroke="#ffb545" />
  <path class="part-lead" d="M1046 545L1140 480H1400" /><path class="part-lead" d="M824 585L630 790H520" />
</svg>
<div class="read hot" style="left: 1430px; top: 150px"><b>104.5</b>degree bend</div>
<div class="read" style="left: 1430px; top: 415px"><b>96</b>pm per bond</div>
<div class="read" style="left: 110px; top: 725px"><b>3</b>atoms</div>
<div class="read" style="left: 110px; top: 110px; color: #58e6ff">SUBJECT: WATER</div>
<script>
// Radius, thickness, dashes in degrees, strength, start angle, unwinding time, slow drift.
const rings = [[270, 5, "110 20 50 25", 1, -200, 1100, 50], [325, 26, ".5 3.5", 0.6, 160, 1400, -30],
  [333, 42, ".7 19.3", 1, 160, 1400, -30], [395, 14, "100 60 30 170", 0.35, -120, 1700, 24],
  [415, 3, "0 150 90 120", 0.8, -120, 1700, 24]]
for (const [r, width, dashes, opacity, from, duration, drift] of rings) {
  document.querySelector("#part svg").insertAdjacentHTML("afterbegin", `<circle cx="960" cy="540" r="${r}"
    pathLength="360" stroke-width="${width}" opacity="${opacity}" stroke-dasharray="${dashes}"
    stroke-dashoffset="-2"/>`)
  const ring = document.querySelector("#part svg circle")
  tl.add(ring, { rotate: [from, 0], scale: [0.45, 1], duration, ease: "outQuint" }, at)
    .add(ring, { rotate: drift, duration: 4000 - duration, ease: "linear" }, at + duration)
}
// One flicker, two frames long.
tl.add("#part svg", { opacity: [1, 0.3, 1], duration: 134, ease: steps(1) }, at + 100)
  .add("#part .subject", { scale: [0.5, 1], duration: 700 }, at)
  .add("#part .plane", { opacity: [0, 1, 1, 1, 0], duration: 1200, ease: "linear" }, at + 500)
  .add("#part .plane", { y: [-170, 120], duration: 1200, ease: "inOutSine" }, at + 500)
  .add(svg.createDrawable(".part-lead"), { draw: ["0 0", "0 1"], duration: 400, delay: stagger(180) },
    at + 700)
document.querySelectorAll("#part .read").forEach((read, i) => {
  const start = at + (i < 3 ? 1080 + i * 180 : 0), value = read.querySelector("b")
  const clipPath = ["inset(-10% 100% -10% 0%)", "inset(-10% -4% -10% 0%)"]
  tl.add(read, { clipPath, duration: 420, ease: steps(12) }, start)
  if (!value) return
  const to = value.textContent, modifier = utils.round(to.split(".")[1]?.length ?? 0)
  tl.add(value, { textContent: [0, +to], modifier, duration: 900, ease: "outQuart" }, start)
})
</script>
