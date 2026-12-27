do: Move on twos: 12 hard steps a second. Prints then stay where they land.
do: A print arrives in one press: a quick drop from 104 to 100 percent.
do: Then cuts appear one after another, in the direction of the carving.
do: Rays and waves shift by one step, over and over, in a loop.
do: Light is rows of cuts, wide in the middle and pointed at both ends.
do: Roughen edges and speckle solid ink. Set colour 4 to 8px out of place.
never: Grey, blur, fades, soft shadows, smooth moves, or even-width lines.
check: At 0.5s only some cuts are there. Large blacks are full of wedges.
bg: #f3e9d6
ink: #181512
accent: #d9432f
font: Archivo Black

<style>
#part { background: #f3e9d6; fill: #f3e9d6; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; filter: url(#part-rough); }
#part .press { transform-origin: 960px 540px; }
#part text { font: 400 200px "Archivo Black"; letter-spacing: -.04em; }
</style>
<svg viewBox="0 0 1920 1080"><defs><filter id="part-rough" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="3" result="wobble" />
  <feDisplacementMap in="SourceGraphic" in2="wobble" scale="10" result="ink" />
  <feTurbulence type="fractalNoise" baseFrequency=".4" numOctaves="2" seed="6" />
  <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -11 7.9" result="specks" />
  <feComposite in="ink" in2="specks" operator="in" /></filter></defs>
  <g class="press black"><path d="M60 60H1860V1020H60Z" fill="#181512" /></g>
  <g id="part-rays"></g><g id="part-sea"></g>
  <g class="press black"><path d="M1290 1020L1335 470H1505L1550 1020Z" />
    <path d="M1310 440H1530V480H1310ZM1330 300L1420 210 1510 300Z" /></g>
  <g class="press red"><path fill="#d9432f"
    d="M1352 306H1502V444H1352ZM1334 580H1524L1532 690H1324ZM1312 800H1544L1552 910H1304Z" /></g>
  <g class="press black"><text x="130" y="300">KEEP</text><text x="130" y="490">WATCH</text></g>
</svg>
<script>
// One gouge mark: pointed at both ends, widest in the middle.
const cut = (x1, y1, x2, y2, w) => {
  const [mx, my, l] = [(x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(x2 - x1, y2 - y1)]
  const [nx, ny] = [((y1 - y2) / l) * w, ((x2 - x1) / l) * w]
  const [a, b] = [`${x1} ${y1}`, `${x2} ${y2}`]
  return `<path class="cut" d="M${a}Q${mx + nx} ${my + ny} ${b}Q${mx - nx} ${my - ny} ${a}Z"/>`
}
let rays = "", sea = ""
for (let i = 0; i <= 32; i++) {
  const a = Math.PI * (0.9 + (i / 32) * 1.2), far = i % 2 ? 400 : 300, [c, s] = [Math.cos(a), Math.sin(a)]
  rays += cut(1420 + c * 130, 375 + s * 130, 1420 + c * far, 375 + s * far, 17)
}
const swell = (x, row) => 650 + row * 62 + Math.sin(x / 95 + row * 0.5) * 24
for (let row = 0; row < 6; row++) for (let x = 95 + (row % 2) * 60; x < 1690; x += 122)
  sea += cut(x, swell(x, row), x + 116, swell(x + 116, row), 16 + row * 3)
document.querySelector("#part-rays").innerHTML = rays
document.querySelector("#part-sea").innerHTML = sea
// Time runs in ticks, 12 a second. Nothing changes between two ticks.
const tick = 1000 / 12
const press = (what, start) => {
  tl.add("#part " + what, { opacity: [0, 1], duration: 1 }, at + start * tick)
  tl.add("#part " + what, { scale: [1.04, 1], duration: 2 * tick, ease: steps(2) }, at + start * tick)
}
const carve = (id, start, each) => tl.add(`#part-${id} .cut`, { opacity: [0, 1], duration: 1,
  delay: (_, i) => Math.floor(i / each) * tick }, at + start * tick)
tl.add("#part .black", { scale: [1.04, 1], duration: 2 * tick, ease: steps(2) }, at)
carve("rays", 1, 2)
carve("sea", 3, 4)
press(".red", 9)
for (let t = 24, n = 1; t < 47; t += 4, n++) {
  tl.set("#part-rays", { rotate: (n % 2) * 3.4, transformOrigin: "1420px 375px" }, at + t * tick)
  tl.set("#part-sea", { translateX: (n % 2) * 28 }, at + t * tick)
}
</script>
