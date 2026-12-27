do: Lines of type rise from behind their own baseline, 1.2 to 1.6s, outQuart.
do: Start the lines 200ms apart. At most two things move at once.
do: The picture opens like a curtain while its image settles from 118 to 100%.
do: Light and shadow drift across the picture for the whole shot.
do: To change shot, grow the picture's frame until it fills the screen.
do: Leave a third of the frame empty. One object, soft side light, 2px rule.
never: Springs, bold, all capitals, pure black or white, fast moves.
check: Early type is cut off at its baseline and the picture is half open.
bg: #3c0f1c
ink: #f3ddd0
accent: #dcb3a4
font: EB Garamond

<style>
#part { background: #3c0f1c; color: #f3ddd0; font: 400 240px/.94 "EB Garamond"; }
#part .text { position: absolute; left: 130px; top: 130px; letter-spacing: -.045em; }
/* The mask is taller than the line, so tails of letters are not cut off. */
#part .line { display: block; overflow: hidden; padding: 0 .17em .23em .04em; margin: 0 0 -.23em -.04em; }
#part .line i { display: block; font-style: normal; }
#part .note { position: absolute; left: 134px; top: 890px; font-size: 48px;
  line-height: 1.2; color: #dcb3a4; }
#part .rule { position: absolute; left: 134px; top: 866px; width: 620px; height: 2px; background: #f3ddd0;
  transform-origin: left; }
#part .picture { position: absolute; left: 1150px; top: 0; width: 640px; height: 1080px; overflow: hidden; }
#part .picture svg { position: absolute; inset: 0; transform-origin: 50% 75%; }
</style>
<div class="text"><span class="line"><i>An hour</i></span><span class="line"><i>of light</i></span></div>
<div class="rule"></div><div class="note"><span class="line"><i>Beeswax, poured by hand</i></span></div>
<div class="picture"><svg viewBox="0 0 640 1080"><defs>
  <linearGradient id="part-wall" x2="1" y2="1"><stop stop-color="#f0c9ae" />
    <stop offset="1" stop-color="#b9705a" /></linearGradient>
  <linearGradient id="part-wax"><stop stop-color="#fdf1e2" /><stop offset=".45" stop-color="#ecc9ab" />
    <stop offset="1" stop-color="#9a5641" /></linearGradient>
  <filter id="part-soft" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="20" /></filter></defs>
  <rect width="640" height="1080" fill="url(#part-wall)" />
  <path class="sun" d="M-160 60L160 -60L620 720L300 880Z" fill="#fff0da" opacity=".7"
    filter="url(#part-soft)" />
  <rect y="830" width="640" height="250" fill="#e3b295" />
  <path class="shade" d="M330 900L700 800V880L350 948Z" fill="#6d2a22" opacity=".55"
    filter="url(#part-soft)" />
  <path d="M190 900Q200 964 300 964T410 900Z" fill="#7c3a2c" />
  <ellipse cx="300" cy="900" rx="110" ry="22" fill="#a3604a" />
  <path d="M250 500Q300 516 350 500V900Q300 920 250 900Z" fill="url(#part-wax)" />
  <ellipse cx="300" cy="500" rx="50" ry="10" fill="#fdf1e2" />
  <path d="M300 500V462" stroke="#5b2a20" stroke-width="5" />
  <path d="M300 350Q344 430 300 474Q256 430 300 350Z" fill="#fff3d8" />
</svg></div>
<script>
const whole = 4000
const slow = (what, props, start, duration, ease = "outQuart") =>
  tl.add("#part " + what, { ...props, duration, ease }, at + start)
slow(".picture", { clipPath: ["inset(45% 0% 0% 0%)", "inset(0% 0% 0% 0%)"] }, 0, 1700, "inOutQuart")
slow(".picture svg", { scale: [1.18, 1] }, 0, 3000, "outCubic")
slow(".text i", { y: ["70%", "0%"], delay: stagger(200) }, 0, 1500)
slow(".rule", { scaleX: [0, 1] }, 1500, 1000, "inOutQuart")
slow(".note i", { y: ["130%", "0%"] }, 1700, 1300)
// The light never stops, so the shot is alive while everything else is still.
slow(".sun", { x: [-90, 60] }, 0, whole, "linear")
slow(".shade", { x: [-20, 14] }, 0, whole, "linear")
</script>
