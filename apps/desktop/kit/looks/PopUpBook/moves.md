do: Layers swing up from flat on a hinge at their lower edge. They stand.
do: The page comes first. Then layers rise back to front, 0.12s apart.
do: Each goes 6 to 8 degrees too far, then back, as stiff paper does.
do: Small parts, such as a sun or a bird, pop up last on a paper strip.
do: Use CSS 3D: 1600px perspective, page at 62 to 68 degrees, 4+ depths.
do: For the next scene, fold everything flat and turn the page.
never: Layers that slide, fade or scale in, or stand without a shadow.
check: At 0.5s some layers are half up. Shadows on the page grow with them.
bg: #fff7e6
ink: #1f5a57
accent: #f0714f
font: Nunito

<style>
#part { background: #e9b872; perspective: 1600px; perspective-origin: 50% 0; }
#part .book { position: absolute; left: 260px; top: 170px; width: 1400px; height: 860px;
  transform-style: preserve-3d; transform: rotateX(64deg); }
#part .page { position: absolute; width: 700px; height: 100%; box-shadow: 0 50px 80px #7a4b1866;
  background: linear-gradient(90deg, #fff7e6 80%, #ecdcbc); }
#part .right { left: 700px; transform-origin: 0 0;
  background: linear-gradient(270deg, #fff7e6 80%, #ecdcbc); }
/* --at is where the hinge sits on the page. */
#part .pop { position: absolute; bottom: calc(100% - var(--at)); left: 0; width: 1400px; height: 420px;
  transform-origin: 50% 100%; filter: brightness(var(--light)); stroke-width: 6; }
#part .shade { position: absolute; left: 80px; top: var(--at); width: 1240px; height: 170px;
  background: linear-gradient(#6b3f1259, #0000); filter: blur(14px); transform-origin: 0 0; }
#part text { font: 900 100px Nunito; fill: #fff7e6; stroke: none; text-anchor: middle; }
</style>
<div class="book">
  <div class="page"></div><div class="page right"></div>
  <i class="shade" style="--at: 130px"></i><i class="shade" style="--at: 300px"></i>
  <i class="shade" style="--at: 470px"></i><i class="shade" style="--at: 660px"></i>
  <svg class="pop last" style="--at: 110px; --light: 1"><path d="M1096 420V120H1116V420Z" fill="#fff7e6" />
    <circle cx="1106" cy="110" r="88" fill="#f7c548" stroke="#ffe39a" /></svg>
  <svg class="pop" style="--at: 130px; --light: .92"><path fill="#8fc7b4" stroke="#b9e2d3"
    d="M60 420V300L220 170 340 260 520 90 700 270 860 200 1010 300 1180 240 1340 330V420Z" /></svg>
  <svg class="pop" style="--at: 300px; --light: .96"><path fill="#3f8f7a" stroke="#6bb8a2"
    d="M70 420V290Q150 220 230 290T390 290T550 290T710 290T870 290T1030 290T1190 290T1330 290V420Z" /></svg>
  <svg class="pop" style="--at: 470px; --light: 1"><path d="M690 300V20H706V300Z" fill="#1f5a57" />
    <path d="M680 40V270H500ZM716 70L870 270H716Z" fill="#fff7e6" stroke="#fff" />
    <path d="M440 290H960L880 420H530Z" fill="#f0714f" stroke="#ff9a7c" /></svg>
  <svg class="pop" style="--at: 660px; --light: 1.05"><path fill="#1f5a57" stroke="#3f8f7a"
    d="M40 420V270Q150 200 260 270T480 270T700 270T920 270T1140 270T1360 270V420Z" />
    <text x="700" y="385">Out to sea</text></svg>
</div>
<script>
// The page lies at 64 degrees, so turning a layer back by 64 stands it upright.
const up = -64
const stand = (what, start) =>
  tl.add("#part " + what, { rotateX: [{ from: 0, to: up - 7, duration: 420, ease: "outQuad" },
    { to: up, duration: 260, ease: "inOutQuad" }], delay: stagger(120) }, at + start)
tl.add("#part .right", { rotateY: [-75, 0], duration: 420, ease: "outCubic" }, at)
tl.set("#part .pop", { visibility: "hidden" }, at)
tl.set("#part .pop:not(.last)", { visibility: "visible" }, at + 300)
stand(".pop:not(.last)", 300)
tl.add("#part .shade", { scaleY: [0, 1], duration: 420, delay: stagger(120), ease: "outQuad" }, at + 300)
tl.set("#part .last", { visibility: "visible" }, at + 1500)
stand(".last", 1500)
tl.add("#part", { perspectiveOrigin: ["45% 0%", "55% 0%"], duration: 4000, ease: "linear" }, at)
</script>
