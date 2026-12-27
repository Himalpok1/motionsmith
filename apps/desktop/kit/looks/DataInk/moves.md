do: Go in order: headline, grey context, then the one accent series.
do: The accent draws on over 1.2 to 1.8s, with a number counting at its tip.
do: The headline says the chart's one point in words, 84 to 96px.
do: Finish with one annotation. Hold the final chart for 2s or more.
do: Bars start at zero. Label each thing directly, in 32 to 36px.
do: Real values only. Ask the user for the data.
never: Boxes, heavy gridlines, legends, invented figures, or a second accent.
check: One still has grey context done and the accent half drawn with a number.
bg: #faf7f0
ink: #1c1c1c
accent: #d9480f
font: Playfair Display

<style>
#part { background: #faf7f0; color: #1c1c1c; }
#part h1 { position: absolute; left: 120px; top: 64px; margin: 0; overflow: hidden; padding-bottom: 16px;
  font: 700 92px/1.1 "Playfair Display"; letter-spacing: -.01em; }
#part h1 span { display: block; }
#part svg { position: absolute; inset: 0; }
#part .bar { stroke: #c6c1b7; stroke-width: 230; }
#part .accent { stroke: #d9480f; }
#part text { font: 400 36px Inter; fill: #5f5c56; text-anchor: middle; }
#part .count { font: 700 92px Inter; letter-spacing: -.04em; fill: #d9480f; }
#part .mark { stroke: #1c1c1c; stroke-width: 3; }
#part .note { fill: #1c1c1c; text-anchor: start; }
</style>
<h1><span>One tower stands two and<br />a half Eiffel Towers tall</span></h1>
<svg viewBox="0 0 1920 1080"></svg>
<script>
const bars = [["Eiffel Tower", 330, 300], ["Shanghai Tower", 632, 720], ["Burj Khalifa", 828, 1320]]
// One scale for bars, labels and marks. Zero sits on the base line.
const y = (metres) => 960 - metres * .68
const [, tallest, x] = bars.at(-1)
document.querySelector("#part svg").innerHTML = bars.map(([label, metres, x], i) =>
  `<path class="bar ${i < 2 ? "context" : "accent"}" d="M${x} 960V${y(metres)}" />
  <text x="${x}" y="1014">${label}</text>` +
  (i < 2 ? `<text class="value" x="${x}" y="${y(metres) - 20}">${metres} m</text>` : "")).join("") +
  [[330, "1 Eiffel"], [660, "2 Eiffels"], [825, "2.5 Eiffels"]].map(([metres, text]) =>
    `<path class="mark" d="M${x + 125} ${y(metres)}h50" />
    <text class="note" x="${x + 195}" y="${y(metres) + 13}">${text}</text>`).join("") +
  `<path d="M120 960H1800" stroke="#1c1c1c" stroke-width="3" /><text class="count" x="${x}"></text>`
const bar = document.querySelector("#part .accent"), count = document.querySelector("#part .count")
// The bar, the number and its place all come from one value, so they never part.
const tip = { metres: 0 }
const place = () => {
  bar.setAttribute("d", `M${x} 960V${y(tip.metres)}`)
  count.setAttribute("y", y(tip.metres) - 26)
  count.textContent = Math.round(tip.metres) + " m"
}
place()
tl.add("#part h1 span", { y: [90, 0], duration: 700 }, at)
  .add(svg.createDrawable("#part .context"), { draw: ["0 .25", "0 1"], duration: 700, ease: "inOutQuad",
    delay: stagger(120) }, at + 150)
  .add("#part .value", { opacity: [0, 1], duration: 200, delay: stagger(120) }, at + 800)
  .add("#part .count", { opacity: [0, 1], duration: 1 }, at + 1000)
  .add(tip, { metres: tallest, duration: 1500, ease: "inOutCubic",
    onUpdate: place, onRender: place }, at + 1000)
  .add(svg.createDrawable("#part .mark"), { draw: ["0 0", "0 1"], duration: 300,
    delay: stagger(120) }, at + 2450)
  .add("#part .note", { opacity: [0, 1], duration: 200, delay: stagger(120) }, at + 2550)
</script>
