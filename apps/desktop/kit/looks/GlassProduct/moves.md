do: Slow and continuous: 1.2 to 2s per move on inOutCubic or outQuint.
do: Cursor arrives, the control responds, then the result appears.
do: Start each move before the last one ends. One idea at a time.
do: Tilt panels 8 to 14 degrees in 1600px perspective. The camera moves past.
do: Glass: 10 to 16% white, a hairline light border, a large soft shadow.
do: Behind it, blurred lights in three related hues drift all the time.
never: Quick moves, flat front-on panels, filler text or fake statistics.
check: The panel's tilt and the lights differ in every still, even the last two.
bg: #1b1440
ink: #ffffff
accent: #ff8a5c
font: Inter

<style>
#part { background: #1b1440; color: #fff; font: 700 48px/1 Inter; letter-spacing: -.02em; }
#part .light { position: absolute; width: 1400px; height: 1400px; border-radius: 50%; filter: blur(170px); }
#part h1 { position: absolute; left: 120px; top: 400px; margin: 0; font: 700 136px/1.03 Inter;
  letter-spacing: -.045em; }
#part .stage { position: absolute; inset: 0; perspective: 1600px; }
#part .panel { position: absolute; left: 960px; top: 230px; width: 780px; height: 570px; border-radius: 32px;
  background: linear-gradient(150deg, #ffffff29, #ffffff1a); transform-style: preserve-3d;
  box-shadow: inset 0 0 0 1.5px #ffffff4d, 0 70px 130px #0b062680; }
#part .panel > * { position: absolute; }
#part .level { left: 60px; top: 150px; font: 700 210px/1 Inter; letter-spacing: -.06em; }
#part .track { left: 60px; top: 440px; width: 660px; height: 72px; border-radius: 36px;
  background: #ffffff29; }
#part .fill { left: 60px; top: 440px; height: 72px; border-radius: 36px; background: #ff8a5c; }
#part .knob { position: absolute; right: -4px; top: -4px; width: 80px; height: 80px; border-radius: 50%;
  background: #fff; }
#part .cursor { left: 26px; top: 26px; width: 70px; height: 84px; }
</style>
<div class="light" style="left: -420px; top: -560px; background: #5b3df5"></div>
<div class="light warm" style="left: 900px; top: 200px; background: #ff8a5c"></div>
<h1>Dim the day<br />down</h1>
<div class="stage"><div class="panel">
  <div style="left: 60px; top: 64px">Living room</div><div class="level"></div>
  <div class="track"></div><div class="fill"><div class="knob"></div></div>
  <svg class="cursor" viewBox="0 0 70 84"><path d="M6 4V66L22 52L33 78L45 73L34 48H56Z" fill="#fff"
    stroke="#1b1440" stroke-width="5" stroke-linejoin="round" /></svg>
</div></div>
<script>
const get = (what) => document.querySelector("#part " + what)
// One value drives the control, the number and the light in the room.
const room = { level: 85 }
const show = () => {
  get(".level").textContent = Math.round(room.level) + "%"
  get(".fill").style.width = 72 + room.level * 5.88 + "px"
  get(".warm").style.opacity = .12 + room.level * .005
}
show()
const knob = (level) => 64 + level * 5.88
tl.add("#part .light", { x: (_, i) => [i ? 120 : 0, i ? -240 : 380], duration: 4000, ease: "linear" }, at)
  .add("#part h1", { y: [70, 0], duration: 1300, ease: "outQuint" }, at)
  .add("#part .panel", { rotateY: [-32, -13], rotateX: [12, 5], x: [200, 0], duration: 1500,
    ease: "outQuint" }, at)
  .add("#part .cursor", { translateX: [800, knob(85)], translateY: [640, 446], duration: 1300,
    ease: "inOutCubic" }, at + 100)
  .add("#part .cursor", { translateX: knob(20), duration: 1400, ease: "inOutCubic" }, at + 1500)
  .add(room, { level: 20, duration: 1400, ease: "inOutCubic", onUpdate: show, onRender: show }, at + 1500)
  .add("#part .panel", { rotateY: -8, x: -60, duration: 2600, ease: "inOutSine" }, at + 1400)
</script>
