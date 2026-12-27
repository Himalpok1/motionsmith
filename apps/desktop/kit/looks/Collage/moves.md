do: Stop motion. A scrap jumps in from off frame in 3 to 5 hard steps.
do: Scraps come one by one. Each lands a little crooked and overlaps others.
do: Every half second a landed scrap twitches by 1 to 2 degrees.
do: Tear edges unevenly with a thin white rim and a short hard shadow.
do: Pictures are black and white with visible dots. One scrap for each word.
do: To change scene, let new scraps jump in and cover the old ones.
never: Smooth easing, fades, soft shadows, straight or level scraps.
check: Frames 0.04s apart are often the same. Rims are torn and white.
bg: #efe9dd
ink: #111111
accent: #ff5a3c
font: Archivo Black

<style>
#part { background: #efe9dd; }
#part .scrap { position: absolute; filter: drop-shadow(8px 10px 0 #0003); }
#part .rim { width: 100%; height: 100%; background: #fff; }
#part .paper { box-sizing: border-box; width: 100%; height: 100%; padding: 14px 44px 24px; }
</style>
<div class="scrap" style="left:860px; top:60px; width:900px; height:800px"><div class="rim">
  <div class="paper" style="background:#ff5a3c"></div></div></div>
<div class="scrap" style="left:760px; top:600px; width:560px; height:400px"><div class="rim">
  <div class="paper" style="background: 0 0/38px 38px linear-gradient(#2b5cff44 3px, #0000 3px),
    0 0/38px 38px linear-gradient(90deg, #2b5cff44 3px, #0000 3px), #fff"></div></div></div>
<div class="scrap" style="left:960px; top:250px; width:840px; height:640px">
  <svg viewBox="0 0 840 640" overflow="visible"><defs>
  <linearGradient id="part-grey"><stop stop-color="#fff" /><stop offset="1" stop-color="#1a1a1a" />
  </linearGradient>
  <pattern id="part-dots" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <circle cx="7" cy="7" r="4.6" fill="#111" /></pattern>
  <path id="part-cup" d="M90 90Q330 40 570 90L566 190Q770 150 760 290T530 440Q500 500 440 520L700 530
    640 600H30L-20 530 220 520Q100 440 90 90ZM562 250Q550 320 545 370 690 370 686 290T562 250Z" /></defs>
  <use href="#part-cup" fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round" />
  <use href="#part-cup" fill="url(#part-grey)" /><use href="#part-cup" fill="url(#part-dots)" opacity=".38" />
  <path d="M110 92Q330 50 550 92 330 140 110 92Z" fill="#111" /></svg></div>
<div class="scrap" style="left:1460px; top:70px; width:240px; height:60px; background:#f7e9a8d9"></div>
<div class="scrap" style="left:80px; top:200px; font:400 190px/1 'Archivo Black'"><div class="rim">
  <div class="paper" style="background:#111; color:#efe9dd">COFFEE</div></div></div>
<div class="scrap" style="left:250px; top:430px; font:900 210px/1 'Playfair Display'"><div class="rim">
  <div class="paper" style="background:#f3b61f; padding-bottom:50px">Break</div></div></div>
<div class="scrap" style="left:150px; top:790px; font:700 46px/1 'Space Mono'"><div class="rim">
  <div class="paper" style="padding:30px 40px">back at eleven</div></div></div>
<script>
// Uneven points round a box. The paper is torn further in, so its white rim shows.
const random = seeded(4), tear = (box, inset, rough) => {
  const sides = [[], [], [], []]
  for (let i = 0; i < 100; i += 8) sides.forEach((side, n) => {
    const [a, b] = [n > 1 ? 100 - i : i, inset + random() * rough]
    const edge = n % 3 ? `calc(100% - ${b}px)` : b + "px"
    side.push(n % 2 ? `${edge} ${a}%` : `${a}% ${edge}`)
  })
  box.style.clipPath = `polygon(${sides.flat()})`
}
document.querySelectorAll("#part .rim").forEach((box) => tear(box, 0, 8))
document.querySelectorAll("#part .rim .paper").forEach((box) => tear(box, 8, 12))
// Time runs in ticks, 12 a second: four hard steps in, then a twitch every 6 ticks.
const tick = 1000 / 12
const jump = (scrap, x, y, turn, start) => {
  tl.add(scrap, { translateX: [x, 0], translateY: [y, 0], rotate: [turn * 4, turn], duration: 4 * tick,
    ease: steps(4) }, at + start * tick)
  for (let t = start + 10, n = 1; t < 47; t += 6, n++)
    tl.set(scrap, { rotate: turn + (n % 2) * 1.5 }, at + t * tick)
}
const from = [[600, 0, -3], [0, 420, 5], [1300, 0, 2], [0, -300, 14], [-1300, 0, -4], [-1200, 0, 2],
  [-900, 0, -2]]
document.querySelectorAll("#part .scrap").forEach((scrap, i) =>
  jump(scrap, ...from[i], i < 2 ? i : i * 4 - 4))
</script>
