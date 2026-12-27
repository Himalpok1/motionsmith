do: Everything moves in steps, 16 pictures a second. Use steps(), never easing.
do: Scenes open and close with an iris on the thing that matters.
do: The frame weaves 1 to 2px and the light flickers 4 to 7% on every picture.
do: Dust changes on every picture. A thin scratch lasts 2 or 3 of them.
do: Words sit on black cards with a thin double border, 0.4s a word, min 1.8s.
do: A 4:3 picture with round corners in a black frame. Flat dark silhouettes.
never: Fades, slides, smooth moves, any colour but warm black and aged cream.
check: A round iris is seen opening or closing. Dust differs in every still.
bg: #14110d
ink: #efe3c8
accent: #c9b78f
font: Playfair Display

<style>
#part { background: #0a0907; }
#part .gate { position: absolute; left: 280px; top: 30px; width: 1360px; height: 1020px; overflow: hidden;
  border-radius: 38px; background: #14110d; }
#part .gate > * { position: absolute; inset: 0; }
#part .set { background: radial-gradient(circle at 50% 46%, #efe3c8, #c9b78f 62%, #6b5b3d); }
#part .card { background: #14110d; text-align: center;
  font: 700 104px/1.25 "Playfair Display"; color: #efe3c8; }
#part .card p { position: absolute; inset: 350px 0 auto; margin: 0; }
#part .light { background: #14110d; }
#part .edge { border-radius: 38px; box-shadow: inset 0 0 190px 45px #0a0907cc; }
</style>
<div class="gate">
  <svg class="set" viewBox="0 0 1360 1020" fill="#14110d">
    <path d="M150 0V330Q150 400 60 420H0V0ZM1210 0V330Q1210 400 1300 420H1360V0Z" opacity=".5" />
    <svg width="1360" height="756"><g class="cat">
      <path d="M800 760Q790 610 800 520L812 420L880 480H960L1028 420L1040 520Q1050 610 1040 760Z" />
      <path d="M872 530v60M968 530v60" stroke="#efe3c8" stroke-width="46" stroke-linecap="round" />
      <path d="M862 562v1M958 562v1" stroke="#14110d" stroke-width="24" stroke-linecap="round" /></g></svg>
    <g class="cake"><path d="M420 730V600H680V730ZM470 590V490H630V590Z" /><circle cx="550" cy="466" r="22" />
      <path d="M380 730H720L690 756H410Z" /></g>
    <path d="M220 756H1140V796H1090L1110 1020H1060L1040 796H320L300 1020H250L270 796H220Z" /></svg>
  <svg viewBox="0 0 1360 1020" fill="#14110d"><mask id="part-hole"><path fill="#fff" d="M0 0H1360V1020H0Z" />
    <circle class="eye" cx="550" cy="600" r="0" /></mask>
    <path mask="url(#part-hole)" d="M0 0H1360V1020H0Z" /></svg>
  <div class="card"><svg viewBox="0 0 1360 1020" fill="none" stroke="#efe3c8" stroke-width="4">
    <path d="M80 80H1280V940H80ZM104 104H1256V916H104Z" />
    <path d="M104 190Q190 190 190 104M1170 104Q1170 190 1256 190M104 830Q190 830 190 916M1170
      916Q1170 830 1256 830" />
  </svg><p>The cake was<br />never found.</p></div>
  <svg class="dirt" viewBox="0 0 1360 1020"></svg><div class="light"></div><div class="edge"></div>
</div>
<script>
const find = (name) => document.querySelector("#part " + name), reel = { n: 0 }, rate = 16
// Weave, light and dirt depend only on the number of the picture.
const picture = () => {
  const n = Math.floor(reel.n + 0.001), r = seeded(n * 97 + 5)
  find(".gate").style.transform = `translate(${r() * 4 - 2}px, ${r() * 4 - 2}px)`
  find(".light").style.opacity = r() * 0.07
  const dust = Array.from({ length: 7 }, () => `<circle cx="${r() * 1360}" cy="${r() * 1020}"
    r="${2 + r() * 4}" fill="${r() > 0.5 ? "#efe3c8" : "#14110d"}" />`).join("")
  const x = 300 + ((Math.floor(n / 9) * 397) % 800)
  find(".dirt").innerHTML = dust + (n % 9 < 3 ? `<path d="M${x} 0h2v1020h-2z" fill="#efe3c8" />` : "")
}
tl.add(reel, { n: [0, 4 * rate], duration: 4000, ease: "linear", onUpdate: picture, onRender: picture }, at)
// `count` pictures, each held for a sixteenth of a second.
const act = (what, props, first, count) => tl.add("#part " + what,
  { ...props, duration: (count * 1000) / rate, ease: steps(count) }, at + (first * 1000) / rate)
act(".eye", { r: [240, 1020] }, 0, 8)
act(".cat", { y: [350, 0] }, 7, 5)
act(".cake", { x: 60 }, 13, 2), act(".cake", { x: 120 }, 17, 2)
act(".eye", { r: 200, cx: 920, cy: 570 }, 20, 5), act(".eye", { r: 0 }, 28, 3)
act(".card", { opacity: [0, 1] }, 31, 1)
picture()
</script>
