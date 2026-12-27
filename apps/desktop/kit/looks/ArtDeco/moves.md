do: Everything opens from the centre line outwards. Both halves mirror.
do: Gold lines draw first, 3 to 6px, in groups of three with even gaps.
do: Fills follow. Rays start folded and open like a hand fan.
do: Titles open from the middle too, 0.8 to 1.2s on inOutCubic or outQuint.
do: Slow and even, then hold still.
do: Use fans, sunbursts, stepped corners and chevrons, all centred.
never: Bounce, tilt, anything off the axis, or shiny plastic gold.
check: Fold any still down the middle: both halves match. Lines come in threes.
bg: #0d1d1c
ink: #f3dfae
accent: #d9b15f
font: League Gothic

<style>
#part { background: #0d1d1c; text-align: center; }
#part svg { position: absolute; inset: 0; }
#part .line { fill: none; stroke: #d9b15f; stroke-width: 4; }
#part h1 { position: absolute; left: 0; right: 0; top: 236px; margin: 0; color: #f3dfae;
  font: 400 290px/1 "League Gothic"; letter-spacing: .08em; text-indent: .08em; }
#part p { position: absolute; left: 0; right: 0; top: 552px; margin: 0; color: #d9b15f;
  font: 700 50px/1 "Playfair Display"; letter-spacing: .04em; }
</style>
<svg viewBox="0 0 1920 1080"><g class="lines"></g><g class="fan" transform="translate(960 1030)"></g></svg>
<h1>ENCORE</h1>
<p>one night only</p>
<script>
// Write the left half, starting on the centre line. The right half is its mirror.
const both = (d, kind) => ["", "translate(1920 0) scale(-1 1)"].map((side) =>
  `<path class="line ${kind}" d="${d}" transform="${side}" />`).join("")
const threes = (d, kind) => [0, 18, 36].map((gap) => both(d(gap), kind)).join("")
document.querySelector("#part .lines").innerHTML =
  threes((g) => `M960 ${50 + g}H${290 + g}V${120 + g}H${170 + g}V${190 + g}H${50 + g}V${1030 - g}H540`,
    "frame") +
  threes((g) => `M960 ${184 + g}L870 ${130 + g}`, "frame") + both("M720 580H330", "rule")
// Rays turn around 0,0, the hub of the fan.
const rays = 17, spread = 172
document.querySelector("#part .fan").innerHTML = Array.from({ length: rays }, (_, i) => {
  const short = Math.floor(i / 2) % 2, long = short ? 300 : 370
  return `<path class="ray" d="M0 0L-26 -${long}A26 26 0 0 1 26 -${long}Z"
    stroke="#0d1d1c" stroke-width="5" fill="${short ? "#14524a" : "#d9b15f"}" />`
}).join("") + '<path d="M-84 0A84 84 0 0 1 84 0Z" fill="#f3dfae" />'
// From the outer rays in, left and right in turn, so the folded fan is symmetrical too.
const angle = (i) => (i % 2 ? 1 : -1) * (.5 - Math.floor(i / 2) / (rays - 1)) * spread
const open = { clipPath: ["inset(-20% 50% -20% 50%)", "inset(-20% 0% -20% 0%)"], duration: 1000,
  ease: "outQuint" }
const even = { duration: 1200, ease: "inOutCubic" }
tl.add(svg.createDrawable("#part .frame"), { draw: ["0 .2", "0 1"], ...even }, at)
  .add("#part .ray", { rotate: (_, i) => [angle(i) * .12, angle(i)], ...even }, at + 100)
  .add("#part h1", open, at + 900)
  .add("#part p", open, at + 1500)
  .add(svg.createDrawable("#part .rule"), { draw: ["0 0", "0 1"], duration: 900,
    ease: "outQuint" }, at + 1600)
</script>
