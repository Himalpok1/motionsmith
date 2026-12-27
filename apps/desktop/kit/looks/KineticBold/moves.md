do: Hit hard: scale from 1.4 to 1 in 0.18s, slam sideways, split, stack, wipe.
do: Give every hit a different move. The next word replaces the last at once.
do: Swap both flat colours on every hit, from one set of four.
do: Time hits to voice or beat. Else one every 0.5s, every fourth held double.
do: One to three words at a time, each filling the frame, 280px or larger.
do: Close a split word within 0.3s. Leave the last word still for 1s.
never: Fades, gentle easing, small text, pictures, or the same move twice.
check: Stills 0.5s apart show other words on other colours, filling the frame.
bg: #0a0a0a
ink: #f6ff4a
accent: #ff4ecd
font: Archivo Black

<style>
#part { background: #0a0a0a; }
#part .hit { position: absolute; inset: 0; display: grid; place-content: center; overflow: hidden;
  text-align: center; font: 400 600px/.78 "Archivo Black"; letter-spacing: -.06em; }
#part .hit b { display: block; font-weight: 400; }
#part .half { position: absolute; inset: 0; display: grid; place-content: center; }
</style>
<div class="hit" style="background: #0a0a0a; color: #f6ff4a; font-size: 1040px"><b>WE</b></div>
<div class="hit" style="background: #ff4ecd; color: #0a0a0a">
  <div class="half" style="clip-path: inset(0 0 50%)">OPEN</div>
  <div class="half" style="clip-path: inset(50% 0 0)">OPEN</div></div>
<div class="hit" style="background: #f6ff4a; color: #0a0a0a; font-size: 760px"><b>THIS</b></div>
<div class="hit" style="background: #ffffff; color: #0a0a0a; font-size: 535px">SATUR<br />DAY</div>
<div class="hit" style="background: #0a0a0a; color: #ff4ecd; font-size: 450px">
  <b>NOON</b><b>NOON</b><b>NOON</b></div>
<script>
// Each hit covers the one before, so nothing has to leave.
const hit = (n, start, what, move) => {
  const id = `#part .hit:nth-of-type(${n})`
  if (start) tl.add(id, { opacity: [0, 1], duration: 1 }, at + start - 2)
  tl.add(id + what, { duration: 180, ease: "outQuart", ...move }, at + start)
}
const beat = 500
hit(1, 0, " b", { scale: [1.4, 1] })
hit(2, beat, " .half", { x: (_, i) => [i ? -700 : 700, 0], duration: 280 })
hit(3, beat * 2, " b", { x: [1900, 0] })
hit(4, beat * 3, "", { clipPath: ["inset(0% 0% 100% 0%)", "inset(0% 0% 0% 0%)"] })
hit(5, beat * 5, " b", { y: (_, i) => [(1 - i) * 350, 0], duration: 240 })
</script>
