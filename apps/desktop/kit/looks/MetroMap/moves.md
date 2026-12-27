do: A line grows at an even speed. Each stop pops open as the line passes it.
do: Then a train, a short white capsule, runs along the line.
do: Lines run level, upright or at 45 degrees only, 20 to 26px, soft bends.
do: Stops are white circles with a thick ink ring. The active one fills.
do: Names are level, 44px or larger, beside the stop. Never on a line.
do: To go on, move the whole map and follow the train.
never: Fades, curves at odd angles, or one colour used for two topics.
check: A still shows a half-grown line, open stops behind it, none ahead of it.
bg: #f7f6f1
ink: #16181d
accent: #e23b2e
font: Inter

<style>
#part { background: #f7f6f1; }
#part svg { position: absolute; inset: 0; }
#part .line { fill: none; stroke-width: 26; stroke-linecap: round; stroke-linejoin: round; }
#part .stop rect { fill: #f7f6f1; stroke: #16181d; stroke-width: 13; }
#part text { font: 700 62px Inter; letter-spacing: -.03em; fill: #16181d; }
#part .badge { fill: #e23b2e; }
</style>
<svg viewBox="0 0 1920 1080">
  <rect class="badge" x="120" y="76" width="112" height="112" rx="18" />
  <text x="157" y="156" style="font: 900 76px Inter; fill: #fff">1</text>
  <text x="264" y="155">Slow bread</text>
  <path class="line other" stroke="#f5a800"
    d="M1500 -20V150Q1500 190 1528 218L1712 402Q1740 430 1740 470V1100" />
  <path class="line other" stroke="#0b6fd6"
    d="M-20 900H560Q600 900 628 872L812 688Q840 660 880 660H1460Q1500 660 1528 688L1940 1100" />
  <path class="line main" stroke="#e23b2e" d="M-80 340H520Q560 340 588 368L812 592Q840 620 880 620H1940" />
  <rect class="train" x="-44" y="-8" width="88" height="16" rx="8" fill="#fff" />
  <g class="stops"></g>
</svg>
<script>
const main = document.querySelector("#part .main"), train = document.querySelector("#part .train")
const long = main.getTotalLength()
const grow = 1500, head = .2, leave = 1500, ride = 2000
// distance along the line, name, where the name sits, and a longer ring for an interchange
const stops = [[380, "Mix", -48, -62], [840, "Rise", 62, -8],
  [1290, "Bake", -72, -66, 40], [1750, "Eat", -48, -66]]
document.querySelector("#part .stops").innerHTML = stops.map(([far, name, x, y, reach = 0]) => {
  const p = main.getPointAtLength(far)
  return `<g transform="translate(${p.x} ${p.y})"><g class="stop"><rect x="-32" y="-32" width="64"
    height="${64 + reach}" rx="32" /></g><text class="name" x="${x}" y="${y}">${name}</text></g>`
}).join("")
// A stop opens at the moment the line's tip gets there.
stops.forEach(([far], i) => {
  const passed = at + Math.max(0, (far / long - head) / (1 - head)) * grow
  tl.add(document.querySelectorAll("#part .stop")[i], { scale: [0, 1], duration: 350, ease: "outBack" },
    passed)
    .add(document.querySelectorAll("#part .name")[i],
      { clipPath: ["inset(-20% 100% -20% 0%)", "inset(-20% -5% -20% 0%)"], duration: 350 }, passed + 80)
    .add(document.querySelectorAll("#part .stop rect")[i],
      { fill: ["#f7f6f1", "#e23b2e"], duration: 120, ease: "linear" }, at + leave + (far / long) * ride)
})
const { translateX, translateY, rotate } = svg.createMotionPath("#part .main")
tl.add(svg.createDrawable("#part .main"), { draw: [`0 ${head}`, "0 1"], duration: grow, ease: "linear" }, at)
  .add(svg.createDrawable("#part .other"), { draw: ["0 .3", "0 1"], duration: grow, ease: "linear" }, at)
  .add(train, { translateX, translateY, rotate, duration: ride, ease: "linear" }, at + leave)
</script>
