do: Angled panels slide in one after another, 0.35 to 0.5s, on outExpo.
do: All panels land within a second. Then a thin light runs over them.
do: The ticker along the bottom moves at a constant speed and never stops.
do: Change scenes with two or three angled bars that sweep across.
do: Cut panel sides at 12 to 15 degrees. Corners are sharp.
do: Lower third: a headline of 4 to 8 words, a small tag above it, a ticker.
never: A real broadcaster's name or logo, invented quotes, chrome, or fades.
check: Every panel edge leans the same way. Ticker text shifts in each still.
bg: #0a1a3a
ink: #ffffff
accent: #1f5eff
font: Oswald

<style>
#part { background: linear-gradient(120deg, #0a1a3a, #0d2a66 60%, #0a1a3a); color: #fff; }
#part .beams { position: absolute; inset: 0 -300px;
  background: repeating-linear-gradient(103deg, #ffffff0d 0 130px, #0000 130px 380px); }
#part .cut { position: absolute; overflow: hidden; transform: skewX(-13deg); }
#part .cut > :first-child { transform: skewX(13deg); }
#part .light { position: absolute; top: 0; bottom: 0; left: -260px; width: 160px;
  background: linear-gradient(90deg, #fff0, #7fb0ffaa, #fff0); }
#part .photo { left: 190px; top: 90px; width: 820px; height: 560px; background: #dce8ff;
  border-right: 20px solid #1f5eff; }
#part .big { position: absolute; left: 1130px; top: 120px; font: 700 250px/1.2 Oswald; }
#part .big div { font: 700 50px/1.3 Inter; color: #bcd3ff; }
#part .tag { left: 120px; top: 690px; background: #e01f2d; font: 700 44px/76px Inter; padding: 0 44px; }
#part .head { left: 90px; top: 766px; width: 1700px; height: 170px; background: #fff; color: #0a1a3a;
  font: 700 104px/164px Oswald; text-indent: 60px; white-space: nowrap; }
#part .ticker { position: absolute; inset: auto 0 0; height: 88px; background: #06122b;
  font: 700 42px/88px Inter; white-space: nowrap; }
#part .ticker div { width: max-content; }
#part .bar { position: absolute; top: 0; height: 1080px; width: 642px; }
</style>
<div class="beams"></div>
<div class="cut photo"><svg viewBox="0 0 820 560" width="820" height="560" stroke-linejoin="round">
  <path d="M330 90H500V310L640 390Q690 430 640 470Q600 490 550 470L360 380Q330 360 330 320Z" fill="#e01f2d" />
  <path d="M330 150H500M330 200H500" stroke="#fff" stroke-width="24" /></svg><div class="light"></div></div>
<div class="big">2 OF 2<div>The pair is back<br />in one drawer</div></div>
<div class="cut tag"><div>AT HOME</div></div>
<div class="cut head"><div>MISSING SOCK FOUND BEHIND SOFA</div><div class="light"></div></div>
<div class="ticker"><div></div></div>
<div class="cut bar" style="background: #1f5eff"></div><div class="cut bar" style="background: #fff"></div>
<div class="cut bar" style="background: #1f5eff"></div>
<script>
document.querySelector("#part .ticker div").textContent = "Laundry day moves to Sunday  •  ".repeat(6)
// anime.js writes the whole transform, so the cut angle goes into every move.
const slide = (what, from, start) =>
  tl.add("#part " + what, { x: [from, 0], skewX: [-13, -13], duration: 500 }, at + start)
slide(".photo", -1300, 350)
slide(".head", 2000, 450)
slide(".tag", -900, 600)
// The last scene leaves behind three bars.
tl.add("#part .bar", { x: (_, i) => [i * 640 - 500, i * 640 + 2100], skewX: [-13, -13],
  duration: 700, ease: "inQuad" }, at)
  .add("#part .big", { x: [1000, 0], duration: 500 }, at + 500)
  .add("#part .light", { x: [0, 2200], duration: 1000, ease: "inOutQuad", delay: stagger(250) }, at + 1200)
  .add("#part .ticker div", { x: [0, -1000], duration: 4000, ease: "linear" }, at)
  .add("#part .beams", { x: [-150, 150], duration: 4000, ease: "linear" }, at)
</script>
