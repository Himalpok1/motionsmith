do: Start with a jump of 2 or 3 frames, then hold steady with a tiny tremble.
do: Glitches are rare, 3 to 6 frames, on a cut or a beat.
do: In a glitch, slices of the picture slip sideways and snap back.
do: A noisy tracking band rolls up the frame and covers every scene change.
do: Bright shapes have red and cyan copies, 4 to 8px apart. Bleed goes right.
do: Scan lines at 12% on top, PLAY, a counter that runs, a wobbling bottom edge.
never: Constant glitching, smooth fades, a second big title, an invented date.
check: One still has slipped slices, the rest are steady. The counter differs.
bg: #120c1f
ink: #f7f2ff
accent: #d0356f
font: Archivo Black

<style>
#part { background: #120c1f; }
#part .slice, #part .picture, #part .lines { position: absolute; inset: 0; }
#part .picture { background: radial-gradient(circle at 50% 46%, #ffd9a8 0 230px, #ffd9a800 232px),
  linear-gradient(#2a1450, #7a2464 48%, #d0356f 78%, #ff8d5c 88%); }
#part .city { position: absolute; bottom: 0; width: 190px;
  background: radial-gradient(#d0356f 4px, #0000 5px) 8px 14px / 38px 46px #120c1f; }
#part .title { position: absolute; inset: 400px 0 auto; text-align: center; font: 400 270px/1 "Archivo Black";
  letter-spacing: -.04em; color: #f7f2ff; text-shadow: -6px 0 #ff2f5f, 6px 0 #1fe0ff, 14px 0 12px #ff2f5f88; }
#part .tape { position: absolute; font: 700 64px/1 "Space Mono"; color: #f7f2ff;
  text-shadow: 4px 0 #ff2f5f99, -4px 0 #1fe0ff99; }
#part .lines { background: repeating-linear-gradient(#0000 0 3px, #0000001f 3px 6px); }
#part .band { position: absolute; top: 0; width: 100%; height: 120px; }
</style>
<div class="picture"><div class="title">LAST TRAIN</div></div>
<div class="tape" style="left:110px;top:90px">&#9654;&#xFE0E; PLAY</div>
<div class="tape clock" style="right:110px;top:90px">0:00:00</div>
<svg class="band"><filter id="part-snow" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency=".008 .5" numOctaves="2" seed="4" />
  <feColorMatrix values="0 0 0 0 1  0 0 0 0 .97  0 0 0 0 1  3.4 0 0 0 -1.7" /></filter>
  <rect width="100%" height="100%" filter="url(#part-snow)" /></svg>
<div class="lines"></div>
<script>
const random = seeded(5), picture = document.querySelector("#part .picture"), count = 9
for (let x = -20; x < 1920; x += 90 + random() * 90)
  picture.insertAdjacentHTML("afterbegin", `<div class="city"
    style="left:${x}px;height:${90 + random() * 170}px"></div>`)
// The same picture in strips, so each strip can slip on its own.
const strips = Array.from({ length: count }, (_, i) => {
  const strip = document.createElement("div")
  strip.className = "slice"
  strip.style.clipPath = `inset(${(i * 100) / count}% 0 ${100 - ((i + 1) * 100) / count}% 0)`
  strip.append(picture.cloneNode(true))
  return strip
})
picture.replaceWith(...strips)
const frame = 1000 / 30
const slip = (start, far, frames) => tl.add(strips, { x: [() => (random() - 0.4) * far, 0],
  duration: frames * frame, ease: steps(3) }, at + start)
slip(0, 520, 3), slip(1330, 340, 5)
// The tremble is under 2px. Only the bottom edge wobbles more.
const clock = document.querySelector("#part .clock"), tape = { n: 0 }
const run = () => {
  const n = Math.floor(tape.n + 0.001), shake = seeded(n), two = (value) => String(value).padStart(2, "0")
  strips.forEach((strip, i) => (strip.firstChild.style.left = shake() * (i === count - 1 ? 26 : 1.5) + "px"))
  clock.textContent = `0:${two(Math.floor(n / 25))}:${two(n % 25)}`
}
tl.add(tape, { n: [0, 100], duration: 4000, ease: "linear", onUpdate: run, onRender: run }, at)
tl.add("#part .band", { translateY: [700, -160], duration: 1100, ease: "linear" }, at)
tl.add("#part .band", { translateY: [1080, -160], duration: 1700, ease: "linear" }, at + 2200)
</script>
