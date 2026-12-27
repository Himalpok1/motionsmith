do: Each thing travels along one axis, straight, and locks onto the grid.
do: Type slides up from its baseline behind a mask. It never just appears.
do: 0.5 to 0.8s on outExpo, 50 to 80ms apart. Then hold for 1.2s or more.
do: Show the 12 columns as thin lines, with 120px margins.
do: One thing fills at least half the frame. Leave a large area empty.
do: To change layout, move the whole grid. Don't fade.
never: Centred text, a second accent, shadows, gradients or rounded cards.
check: Left edges sit on column lines. Early stills show type cut by a mask.
bg: #f3efe6
ink: #111111
accent: #e63322
font: Inter

<style>
#part { background: #f3efe6; color: #111; }
#part .grid { position: absolute; inset: 0; }
#part .column { position: absolute; top: 0; width: 2px; height: 1080px; background: #11111126;
  transform-origin: top; }
#part .mask { position: absolute; overflow: hidden; }
#part .mask span { display: block; }
#part .word { left: 88px; top: 330px; height: 660px; padding-right: 60px; font: 900 590px/560px Inter;
  letter-spacing: -.06em; }
#part .note { top: 120px; font: 400 42px/54px Inter; }
#part .disc { position: absolute; left: 1520px; top: 120px; width: 280px; height: 280px;
  border-radius: 50%; background: #e63322; }
#part .rule { position: absolute; left: 120px; top: 984px; width: 1680px; height: 24px; background: #111;
  transform-origin: left; }
</style>
<div class="grid">
  <div class="disc"></div>
  <div class="mask note" style="left: 120px"><span>The last one</span><span>leaves at 0:40.</span></div>
  <div class="mask note" style="left: 680px"><span>Every line,</span><span>every stop.</span></div>
  <div class="mask word"><span>Night</span></div>
  <div class="rule"></div>
</div>
<script>
const grid = document.querySelector("#part .grid")
// Column n starts at 120 + n * 140. Place everything on these lines.
for (let n = 12; n >= 0; n--)
  grid.insertAdjacentHTML("afterbegin", `<div class="column" style="left: ${120 + n * 140}px"></div>`)
// One axis for each move: x or y, never both.
const lock = (what, axis, from, start, duration = 700) =>
  tl.add("#part " + what, { [axis]: [from, axis.startsWith("scale") ? 1 : 0], duration,
    ease: "outExpo", delay: stagger(60) }, at + start)
lock(".grid", "x", 420, 0, 800)
lock(".column", "scaleY", .4, 0)
lock(".disc", "x", -840, 0, 800)
lock(".word span", "y", 420, 150, 800)
lock(".rule", "scaleX", 0, 750)
lock(".note span", "y", 110, 900)
</script>
