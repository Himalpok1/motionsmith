do: Stitches appear one by one, whole, in sewing order. None of them moves.
do: Sew the parts below first: stems, then leaves, then petals.
do: Sew letters from left to right in steps, in striped thread, 280px and up.
do: Fill shapes with short 8px threads, side by side, in two close tones.
do: A running stitch, 30px dashes and 22px gaps, borders the whole shot.
do: To change scene, slide the whole cloth on to a fresh part.
never: Flat filled shapes, fades, or a sewn part that slides or bounces.
check: At 1s shapes are half sewn. You can count threads and see the weave.
bg: #2f6e5f
ink: #f3dfb8
accent: #f7b733
font: Nunito

<style>
#part { background: linear-gradient(115deg, #ffffff1c, #fff0 30%, #0000001c 52%, #fff0 68%, #ffffff12),
  repeating-linear-gradient(0deg, #00000026 0 2px, #0000 2px 9px),
  repeating-linear-gradient(90deg, #ffffff1c 0 3px, #00000014 3px 9px), #2f6e5f; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#part g { filter: drop-shadow(0 4px 2px #0b2a2399); fill: none; stroke-width: 8; stroke-linecap: round; }
#part text { font: 900 300px Nunito; fill: url(#part-satin); letter-spacing: -.02em; }
</style>
<svg viewBox="0 0 1920 1080"><defs>
  <pattern id="part-satin" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
    <rect width="11" height="11" fill="#f3dfb8" /><rect width="11" height="3.5" fill="#fff8e4" />
    <rect y="7.5" width="11" height="3" fill="#caa877" /></pattern>
  <mask id="part-sewn"><path class="lead" d="M70 70H1850V1010H70Z" fill="none" stroke="#fff"
    stroke-width="40" /></mask></defs>
  <g mask="url(#part-sewn)"><path d="M70 70H1850V1010H70Z" stroke="#f3dfb8" stroke-dasharray="30 22" /></g>
  <g id="part-threads"></g>
  <g><text x="150" y="630">Swim</text></g>
</svg>
<script>
// Satin stitch: threads slant from a middle vein to each edge, a little loose.
const random = seeded(3)
const loose = (n) => (n + random() * 3 - 1.5).toFixed(1)
const threads = []
const sew = (x1, y1, x2, y2, color) => threads.push(
  `<line x1="${loose(x1)}" y1="${loose(y1)}" x2="${loose(x2)}" y2="${loose(y2)}" stroke="${color}"/>`)
const fill = (x, y, angle, length, width, tones) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  for (let i = 0; i <= length; i += 8) tones.forEach((color, n) => {
    const w = width * Math.sin((Math.PI * (i + 6)) / (length + 12)) ** 0.7
    const [a, b] = [i + w * 0.4, n ? w : -w]
    sew(x + c * i, y + s * i, x + c * a - s * b, y + s * a + c * b, color)
  })
}
for (let x = 170; x < 1740; x += 44)
  sew(x, 860 + Math.sin(x / 50) * 16, x + 26, 860 + Math.sin((x + 26) / 50) * 16, "#f3dfb8")
fill(1540, 520, -0.62, 230, 58, ["#f7b733", "#ffd36b"])
fill(1540, 540, 0.62, 230, 58, ["#ffd36b", "#f7b733"])
fill(1040, 530, 0, 560, 165, ["#c4573a", "#e0714f"])
fill(1300, 540, 0.5, 170, 40, ["#f7b733", "#ffd36b"])
for (let i = 0; i < 18; i++) {
  const [x, y] = [1140 + Math.cos(i * 2.4) * 5 * i ** 0.5, 480 + Math.sin(i * 2.4) * 5 * i ** 0.5]
  sew(x, y, x + 3, y, "#22304f")
}
document.querySelector("#part-threads").innerHTML = threads.join("")
// The first stitches are already in the cloth. The rest land one after the other.
const rest = [...document.querySelectorAll("#part-threads line")].slice(16)
tl.add(rest, { opacity: [0, 1], duration: 1, delay: (_, i) => (i / rest.length) * 2500 }, at)
tl.add("#part text", { clipPath: ["inset(0% 82% 0% 0%)", "inset(0% 0% 0% 0%)"], duration: 2300,
  ease: steps(60) }, at)
tl.add(svg.createDrawable("#part .lead"), { draw: ["0 .2", "0 1"], duration: 3800, ease: "linear" }, at)
</script>
