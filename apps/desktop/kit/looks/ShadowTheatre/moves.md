do: A hand moves the puppets. They come in from the side on thin sticks.
do: They walk with a small rocking step, tilting from the foot of the stick.
do: Give each a joint that swings: a wing, leg, arm or neck. Flip to turn.
do: Scenery slides in on rails. Far pieces are larger, paler and blurred.
do: The lamp swings a little and flickers slowly. The cloth weave shows.
do: To change scene, dim the lamp, swap the puppets and bring it back.
never: Faces from the front, colour on puppets, fades or puppets that float.
check: Light shows through holes in the puppet. Its stick leaves the frame.
bg: #f29a3a
ink: #1c0d08
accent: #7a2d12
font: Playfair Display

<style>
#part { background: #1c0d08; }
#part .lamp { position: absolute; inset: -160px; background: radial-gradient(circle at 52% 44%,
  #fff0c2, #ffe2a0 14%, #f29a3a 44%, #a8481c 70%, #7a2d12); }
#part .weave { position: absolute; inset: 0; box-shadow: inset 0 0 260px 60px #1c0d08;
  background: repeating-linear-gradient(#5a200a1c 0 3px, #0000 3px 7px),
  repeating-linear-gradient(90deg, #5a200a1c 0 3px, #0000 3px 7px); }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: #1c0d08; overflow: visible; }
#part .near { filter: blur(1px); } #part .far { filter: blur(12px); opacity: .45; }
#part .line { fill: none; stroke: #1c0d08; stroke-width: 9; stroke-linecap: round; }
#part text { font: 700 118px "Playfair Display"; letter-spacing: -.02em; fill: #ffe2a0; text-anchor: middle; }
</style>
<div class="lamp"></div>
<svg class="far" viewBox="0 0 1920 1080"><g class="rail">
  <path d="M-300 1080V800Q200 640 620 780T1300 760T2200 720V1080Z" />
  <path class="line" style="stroke-width: 26" d="M1660 1080Q1640 700 1720 330" />
  <path d="M1700 420Q1700 250 1760 170 1780 300 1735 430Z" /></g></svg>
<svg class="near" viewBox="0 0 1920 1080"><g transform="translate(1290 560)">
  <g class="bird" style="transform-origin: 0 620px">
    <path class="line" d="M0 96V700M-60 70L-190 210 -330 230M-20 80L-140 240 -280 280" />
    <path fill-rule="evenodd" d="M-300 60Q-160 -70 40 -60 130 -60 150 -150 160 -270 250 -300 310 -310 330
      -276L480 -240 328 -236Q250 -220 236 -120 220 70 40 100 -120 120 -300 60ZM280 -282a11 11 0 1 0 .1 0Z
      M60 40q40-50 100-40-30 60-100 40ZM-60 60q40-50 100-40-30 60-100 40ZM-180 62q40-40 90-34-30 50-90 34Z" />
    <path class="wing" style="transform-origin: 30px -20px" fill-rule="evenodd" d="M60 20Q-90 -40 -170 -200
      -230 -330 -210 -440 -60 -400 40 -260 120 -130 60 20ZM-10 -90Q-90 -170 -120 -290 -40 -220 -10 -90Z
      M40 -110Q20 -210 -50 -290 40 -250 40 -110Z" /></g></g>
  <path class="reeds" d="M-100 1080V980Q500 900 1000 970T2100 940V1080Z
    M150 1000Q160 800 120 640 190 800 176 1000ZM230 1000Q250 860 310 740 280 880 256 1000Z
    M90 990Q80 880 20 790 100 880 112 990Z" />
  <g class="sign"><path class="line" d="M250 170V-400M750 170V-400" />
    <path d="M120 150Q500 120 880 150L860 440Q500 470 140 440Z" />
    <text x="500" y="280">The crane</text><text x="500" y="400">comes home</text></g>
</svg>
<div class="weave"></div>
<script>
const sway = "inOutSine"
// A puppet crosses in small steps, rocking on its stick while its joint swings.
const walk = (puppet, joint, from, start, count, step = 300) => {
  tl.add(puppet, { translateX: [from, 0], duration: count * step, ease: "outSine" }, at + start)
  for (let i = 0; i <= count; i++) {
    const [when, side] = [at + start + i * step, i === count ? 0 : i % 2 ? 1 : -1]
    tl.add(puppet, { rotate: side * 2.2, translateY: side < 0 ? -14 : 0, duration: step, ease: sway }, when)
    tl.add(joint, { rotate: side * 16, duration: step, ease: sway }, when)
  }
}
walk("#part .bird", "#part .wing", -1050, 0, 8)
tl.add("#part .rail", { translateX: [420, 0], duration: 2600, ease: "outSine" }, at)
tl.add("#part .reeds", { translateX: [-260, 0], duration: 1300, ease: "outSine" }, at)
tl.add("#part .sign", { translateY: [-560, 0], duration: 1000, ease: "outSine" }, at + 1300)
tl.add("#part .lamp", { opacity: [0.55, 1], duration: 700, ease: "outQuad" }, at)
for (let i = 0; i < 4; i++) {
  tl.add("#part .lamp", { translateX: i % 2 ? -45 : 45, duration: 1000, ease: sway }, at + i * 1000)
  tl.add("#part .lamp", { opacity: i % 2 ? 1 : 0.9, duration: 700, ease: sway }, at + 900 + i * 700)
}
</script>
