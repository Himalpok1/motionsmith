do: Tiles come from slightly below at 92% size, 60 to 80ms apart, on outExpo.
do: Then each tile does its own small action in turn. The others rest.
do: Each tile shows one real thing working: a switch, a chart, a number.
do: Use a grid of 4 by 3 cells, 22 to 28px gaps. Tiles span 1 to 4 cells.
do: One tile is the hero and holds the main claim.
do: To go deeper, one tile grows until it fills the frame.
never: Spinning, bouncing, dark shadows, paragraphs, or tiles all one size.
check: Early stills show tiles still rising. Later ones differ in one tile each.
bg: #eceef3
ink: #14161c
accent: #5b4bff
font: Inter

<style>
#part { background: #eceef3; color: #14161c; font: 700 44px/1.1 Inter; letter-spacing: -.03em; }
#part .grid { position: absolute; inset: 60px 80px; display: grid; gap: 26px;
  grid-template: repeat(3, 1fr) / repeat(4, 1fr); }
#part .tile { position: relative; overflow: hidden; border-radius: 40px; background: #fff;
  box-shadow: 0 20px 50px #1a1f3a12; }
#part .label { position: absolute; left: 40px; bottom: 36px; }
#part .big { position: absolute; left: 40px; top: 36px; font: 900 128px/.95 Inter; letter-spacing: -.06em; }
#part .water { position: absolute; inset: 0; background: #5b4bff; transform-origin: bottom; }
#part .switch { position: absolute; left: 40px; top: 40px; width: 190px; height: 104px; border-radius: 52px;
  background: #d5d8e2; }
#part .switch i { position: absolute; left: 11px; top: 11px; width: 82px; height: 82px; border-radius: 50%;
  background: #fff; }
#part .day { position: absolute; top: 44px; width: 120px; height: 120px; border-radius: 50%;
  background: #e4e6f2; }
#part .day i { position: absolute; inset: 0; border-radius: 50%; background: #5b4bff; }
</style>
<div class="grid">
  <div class="tile" style="grid-area: 1/1/3/3; background: #5b4bff; color: #fff">
    <div class="big" style="font-size: 154px">Never kill<br />a fern<br />again.</div></div>
  <div class="tile" style="grid-area: 1/3/3/4"><div class="water"></div>
    <div class="label" style="color: #fff">Watered</div></div>
  <div class="tile" style="grid-area: 1/4/2/5"><div class="switch"><i></i></div>
    <div class="label">Remind me</div></div>
  <div class="tile" style="grid-area: 2/4/3/5; background: #14161c; color: #fff">
    <div class="big count">0</div><div class="label">happy plants</div></div>
  <div class="tile" style="grid-area: 3/1/4/5"><div class="label">This week</div></div>
</div>
<script>
const week = document.querySelector("#part .tile:last-child")
for (let day = 0; day < 7; day++)
  week.insertAdjacentHTML("beforeend",
    `<div class="day" style="left: ${620 + day * 154}px; top: 90px"><i></i></div>`)
// Frame one already has the first tiles on their way up.
tl.add("#part .tile", { y: (_, i) => [160 - (i < 2 ? 90 : 0), 0], scale: [.92, 1], duration: 900,
    delay: stagger(70) }, at)
  .add("#part .tile", { opacity: (_, i) => [i < 3 ? 1 : 0, 1], duration: 120, ease: "linear",
    delay: stagger(70) }, at)
// One action after another: the eye follows from tile to tile.
const turn = (n, what, move) =>
  tl.add("#part " + what, { duration: 500, ease: "inOutQuart", ...move }, at + 800 + n * 480)
const plants = { n: 0 }, count = document.querySelector("#part .count")
const show = () => { count.textContent = Math.round(plants.n) }
turn(0, ".water", { scaleY: [.22, .8], duration: 700 })
turn(1, ".switch i", { x: [0, 86], duration: 350 })
turn(1, ".switch", { backgroundColor: ["#d5d8e2", "#5b4bff"], duration: 350 })
tl.add(plants, { n: 12, duration: 600, ease: "outQuart", onUpdate: show, onRender: show }, at + 800 + 2 * 480)
turn(3, ".day i", { scale: (_, i) => [0, i < 5 ? 1 : 0], duration: 350, ease: "outExpo", delay: stagger(70) })
</script>
