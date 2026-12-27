do: One slow camera push for the whole shot. Near layers grow more than far.
do: Letters surface from a slight blur in a loose order over 1.5 to 2s.
do: The title grows a few percent while it stands. Hold it 1.5s or more.
do: One strong light behind dark layers, with haze between them.
do: Film grain jumps 12 times a second. A 2.39:1 picture, bars of 138px.
do: Cut to black between titles. One line of type at a time.
never: Bounces, fast moves, letters from left to right, type on the bright part.
check: Early letters are blurred unevenly. Later the near layer is larger.
bg: #0a1a24
ink: #fff7ea
accent: #f2a765
font: Outfit

<style>
#part { background: #000; }
#part .shot { position: absolute; inset: 138px 0; overflow: hidden;
  background: linear-gradient(#0a1a24 5%, #1d4350 38%, #a7644a 70%, #f2a765 88%); }
#part .shot > * { position: absolute; }
#part .sun { left: 1210px; top: 500px; width: 170px; height: 170px; border-radius: 50%; background: #fffaf0;
  box-shadow: 0 0 60px 30px #ffe9c4, 0 0 180px 100px #ffbf7acc, 0 0 450px 280px #ff8a4a59; }
#part svg { inset: 0; width: 1920px; height: 804px; overflow: visible; }
#part .haze { left: -200px; width: 2320px; height: 260px; filter: blur(38px);
  background: linear-gradient(90deg, #f7b98200, #f7b982aa 62%, #f7b98200); }
#part .flare { left: 200px; top: 582px; width: 1700px; height: 6px; border-radius: 50%; filter: blur(2px);
  background: linear-gradient(90deg, #8fd6ff00, #cfeeff 64%, #8fd6ff00); }
#part h1 { left: 0; right: 0; top: 150px; margin: 0; text-align: center; white-space: pre;
  font: 400 112px/1 Outfit; color: #fff7ea; text-shadow: 0 0 50px #ffce9a80; }
#part h1 span { display: inline-block; margin: 0 24px; }
#part .grain { inset: -60px; width: 2040px; height: 924px; mix-blend-mode: overlay; opacity: .5; }
</style>
<div class="shot"><div class="sun"></div>
  <svg class="far"></svg><div class="haze" style="top:520px"></div>
  <svg class="middle"></svg><div class="haze" style="top:640px;opacity:.4"></div>
  <svg class="near"></svg><div class="flare"></div><h1>THE LONG WOOD</h1>
  <svg class="grain"><filter id="part-noise"><feTurbulence type="fractalNoise" baseFrequency=".6" seed="3" />
    <feColorMatrix type="saturate" values="0" /></filter>
    <rect width="100%" height="100%" filter="url(#part-noise)" /></svg></div>
<script>
const random = seeded(8), whole = 4000
// A row of firs with ragged sides. Lower, larger and darker is nearer.
const firs = (layer, colour, foot, size, step) => {
  let d = `M-300 ${foot}H2300V1300H-300Z`
  for (let x = -300; x < 2300; x += step * (0.6 + random())) {
    const high = size * (0.6 + random() * 0.6), tiers = [1, 2, 3, 4, 5, 6]
    const side = (way) => tiers.flatMap((n) => [1, 0.55].map((part) =>
      `L${x + (way * part * high * n) / 34} ${foot + 9 - high * (1 - n / 6) - (part < 1 ? 5 : 0)}`))
    d += `M${x} ${foot - high}${side(1).join("")}${side(-1).reverse().join("")}Z`
  }
  document.querySelector("#part " + layer).innerHTML = `<path d="${d}" fill="${colour}" />`
}
firs(".far", "#8a4d43", 640, 130, 46), firs(".middle", "#33303a", 730, 260, 110)
firs(".near", "#0a1016", 800, 330, 190)
const push = (what, scale, from) => tl.add("#part " + what,
  { scale: [1, scale], translateY: [from, 0], duration: whole, ease: "linear" }, at)
push(".far", 1.03, 0), push(".middle", 1.08, 0), push(".near", 1.2, 0)
push(".sun", 1.02, 50), push(".flare", 1, 50)
tl.add("#part .haze", { x: [-90, 100], duration: whole, ease: "linear" }, at)
const title = document.querySelector("#part h1")
title.innerHTML = [...title.textContent].map((c) => (c === " " ? "&ensp;" : `<span>${c}</span>`)).join("")
tl.add(title.children, { opacity: [0.25, 1], filter: ["blur(14px)", "blur(0px)"], duration: 1200,
  ease: "outSine", delay: () => random() * 1000 }, at)
tl.add(title, { scale: [0.95, 1.03], duration: whole, ease: "linear" }, at)
const grain = document.querySelector("#part .grain"), reel = { n: 0 }
const spots = [[0, 0], [40, -30], [-30, 25], [20, 40], [-45, -20]]
const jump = () => (grain.style.translate = spots[Math.floor(reel.n) % 5].map((v) => v + "px").join(" "))
tl.add(reel, { n: [0, (whole / 1000) * 12], duration: whole, ease: "linear",
  onUpdate: jump, onRender: jump }, at)
</script>
