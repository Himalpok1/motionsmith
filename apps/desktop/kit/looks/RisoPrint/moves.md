do: Print in passes. Ink one sweeps in by steps, then ink two lands on top.
do: Ink two lands off its place, then jumps 3 to 8px away from ink one.
do: Move ink two as one plate: a new small offset every 4 to 6 frames.
do: Multiply the inks, so overlaps give a third, darker colour.
do: Shade with halftone dots. Put coarse grain over all the ink.
do: Print type in one ink, with an offset copy in the other.
never: Smooth floating, fades, gradients, a third ink, perfect registration.
check: At 0.5s only ink one is there. Later, type shows a fringe of ink two.
bg: #f4efe2
ink: #1d5bd8
accent: #ec3b26
font: Archivo Black

<style>
#part { background: #f4efe2; }
#part .plate { position: absolute; inset: 0; mix-blend-mode: multiply; }
#part .one { --ink: #ec3b26; }
#part .two { --ink: #1d5bd8; }
#part .plate * { position: absolute; }
#part .bowl { left: 760px; top: 480px; width: 960px; height: 480px; border-radius: 0 0 480px 480px;
  background: var(--ink); }
#part .foot { left: 1060px; top: 950px; width: 360px; height: 50px; background: var(--ink); }
#part .moon { left: 930px; top: 70px; width: 620px; height: 620px; border-radius: 50%;
  background: radial-gradient(circle, var(--ink) 42%, #0000 46%) 0 0 / 32px 32px; }
#part .line { left: 130px; top: 940px; width: 520px; height: 24px; background: var(--ink); }
#part .word { left: 120px; font: 400 230px/1 "Archivo Black"; letter-spacing: -.05em; color: var(--ink); }
#part svg { position: absolute; width: 100%; height: 100%; opacity: .5; mix-blend-mode: screen; }
</style>
<div class="plate one"><div class="bowl"></div><div class="foot"></div>
  <div class="word" style="top: 130px">Soup</div><div class="word" style="top: 340px">night</div></div>
<div class="plate two"><div class="moon"></div><div class="line"></div>
  <div class="word" style="top: 130px">Soup</div><div class="word" style="top: 340px">night</div></div>
<svg><filter id="part-grain"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="4" />
  <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 1.6 0 0 0 -.75" /></filter>
  <rect width="100%" height="100%" filter="url(#part-grain)" /></svg>
<script>
// One pass of the drum: a plate is uncovered from the left in hard steps.
const pass = (plate, start, covered = 100) =>
  tl.add("#part " + plate, { clipPath: [`inset(0% ${covered}% 0% 0%)`, "inset(0% 0% 0% 0%)"],
    duration: 600, ease: steps(8) }, at + start)
pass(".one", 0, 50)
pass(".two", 700)
// Ink two never sits still: a new offset every 5 frames, held, not eased.
const random = seeded(7), every = 5000 / 30
const offset = () => 3 + random() * 5
tl.set("#part .two", { translateX: 20, translateY: -14 }, at)
for (let t = 1350; t < 3900; t += every)
  tl.set("#part .two", { translateX: offset(), translateY: offset() }, at + t)
</script>
