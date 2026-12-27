do: Text types on in whole characters, 24 to 40 a second, with steps().
do: A new line pushes the older lines up by exactly one row, in one jump.
do: Progress bars fill in whole blocks, never smoothly.
do: A block cursor follows the text, then blinks every half second.
do: One phosphor colour on black: scan lines, soft glow, rounded screen.
do: To change the scene, clear the screen and start typing again.
never: Text that slides, scales or fades. A second colour. A glow over 14px.
check: A line is cut off at a whole character. Old lines are higher later on.
bg: #020a05
ink: #58ff9b
accent: #58ff9b
font: IBM Plex Mono

<style>
#part { background: #000; }
#part .screen { position: absolute; inset: 50px; border-radius: 50px; overflow: hidden;
  background: radial-gradient(circle at 50% 45%, #062314, #020a05 72%); }
#part .rows { position: absolute; left: 110px; bottom: 70px; color: #58ff9b;
  font: 400 62px/100px "IBM Plex Mono"; text-shadow: 0 0 13px #58ff9b99; }
#part p { display: flex; align-items: center; margin: 0; white-space: pre; }
#part b { height: 100px; font-weight: inherit; overflow: hidden; }
#part i { width: 1ch; height: 1.15em; background: #58ff9b; opacity: 0; }
#part .dim { opacity: .45; }
#part .bar { height: 56px; background: repeating-linear-gradient(90deg, #58ff9b 0 1.7ch, #0000 1.7ch 2ch); }
#part .key { font-size: 148px; line-height: 200px; font-weight: 700; }
#part .key b { height: 200px; }
#part .lines { position: absolute; inset: 0;
  background: repeating-linear-gradient(#0000 0 3px, #0004 3px 6px); }
</style>
<div class="screen">
  <div class="rows">
    <p class="dim"><b>TIDE STATION 04</b><i></i></p>
    <p><b>&gt; battery at 92%</b><i></i></p>
    <p><b>&gt; wake the buoy</b><i></i></p>
    <p><b>&gt; read water level</b><i></i></p>
    <p style="height: 100px"><b class="bar"></b><i></i></p>
    <p><b>&gt; 2.4 m and rising</b><i></i></p>
    <p class="key"><b>HIGH TIDE 18:40</b><i></i></p>
  </div>
  <div class="lines"></div>
</div>
<script>
const rows = [...document.querySelectorAll("#part p")], ready = 2
let start = at, hidden = rows.slice(ready + 1).reduce((sum, row) => sum + row.offsetHeight, 0)
rows.forEach((row, i) => {
  const [text, cursor] = row.children
  // A bar is ten blocks, each two characters wide.
  const count = text.textContent.length || 10, cell = text.textContent ? 1 : 2
  // Frame one is already busy: two lines stand and the third is half typed.
  const from = i < ready ? count : i > ready ? 0 : 9, duration = (count - from) * 32
  if (i > ready) hidden -= row.offsetHeight
  const width = [from * cell + "ch", count * cell + "ch"], ease = steps(count - from || 1)
  tl.set("#part .rows", { y: hidden }, start).add(text, { width, duration, ease }, start)
  if (i < ready) return
  tl.set(cursor, { opacity: 1 }, start)
  start += duration + 130
  if (row !== rows.at(-1)) tl.set(cursor, { opacity: 0 }, start)
})
for (let i = 1; i < 4; i++) tl.set(rows.at(-1).lastChild, { opacity: 1 - (i % 2) }, start + i * 500)
</script>
