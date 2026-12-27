do: Move in whole pixels: one step for each pixel, never in between.
do: Walk with two poses, 8 changes a second. Jump quick up, quick down.
do: A collected thing hops 7 pixels and vanishes, and the counter goes up.
do: Layers further away scroll more slowly.
do: Draw all on one 160 by 90 grid, enlarged. Sprites are rows of letters.
do: Blink a finished title twice in hard cuts. Each goal is a level.
never: Blur, fades, easing curves, rotation, or two pixel sizes.
check: Every edge sits on the same 12px grid. The counter changes.
bg: #241b4b
ink: #fff6e0
accent: #ffd23f
font: Space Mono

<style>
#part { background: #241b4b; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; shape-rendering: crispEdges; }
</style>
<svg viewBox="0 0 160 90"><g class="far"></g><g class="near"></g><g class="ground"></g><g class="drops"></g>
  <g class="hero"></g><g class="count"></g><g class="title"></g></svg>
<script>
const colors = { k: "#120e2b", w: "#fff6e0", b: "#3fb6ff", y: "#ffd23f", o: "#ff7a4d", g: "#45d19a",
  p: "#4a2f8a", u: "#6a45b5" }
const dot = (x, y, c, w = 1, h = 1) => `<path fill="${colors[c]}" d="M${x} ${y}h${w}v${h}h-${w}Z"/>`
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join("")
const put = (name, html) => (document.querySelector("#part ." + name).innerHTML = html)
// A sprite is rows of letters, one letter for each pixel. A point is empty.
const sprite = (rows) => rows.split(" ").map((row, y) =>
  [...row].map((c, x) => (colors[c] ? dot(x, y, c) : "")).join("")).join("")
const duck = ".....kkkk... ....kyyyyk.. ....kywkyk.. ....kykkyook kk..kyyyyook kykkyyyyyk.. " +
  "kyyyyooyyk.. kyyoooyyyk.. .kyyyyyyk... ..kkkkkk.... "
const poses = [duck + "...o....o... ...oo...oo..", duck + ".....oo..... .....ooo...."]
const drop = sprite("...k... ..kbk.. .kbbbk. kbwbbbk kbwbbbk .kbbbk. ..kkk..")
// Letters are 3 by 5 blocks with a shadow one pixel to the lower right.
const font = { G: "111100101101111", O: "111101101101111", A: "010101111101101", L: "100100100100111",
  0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111" }
const glyph = (name, x, y, size, color) => ["k", color].map((c, front) => many(15, (i) => +font[name][i] ?
  dot(x + (i % 3) * size + 1 - front, y + Math.floor(i / 3) * size + 1 - front, c, size, size) : "")).join("")
const random = seeded(8), any = (n) => Math.floor(random() * n)
const hills = (c, base, size) => many(200, (x) => {
  const h = Math.round(base + Math.sin(x / size) * 6 + Math.sin(x / size / 0.37) * 3)
  return dot(x, 74 - h, c, 1, h)
})
put("far", many(40, (i) => dot(any(170), any(45), i % 4 ? "u" : "w")) + hills("p", 26, 19))
put("near", hills("u", 13, 12))
put("ground", dot(0, 74, "g", 160, 4) + dot(0, 78, "p", 160, 12) + many(20, (i) => dot(i * 8, 78, "g", 3)))
put("drops", many(3, (i) => `<g transform="translate(${44 + i * 32} 43)"><g class="drop">${drop}</g></g>`))
put("hero", many(2, (i) => `<g class="pose">${sprite(poses[i])}</g>`))
put("count", `<g transform="translate(6 6)">${drop}</g>` +
  many(4, (n) => `<g class="digit">${glyph(n, 16, 7, 1, "w")}</g>`))
put("title", many(4, (i) => `<g id="part-l${i}">${glyph("GOAL"[i], 57 + i * 12, 12, 3, "y")}</g>`))
// The move for everything: as many steps as there are pixels to cross.
const go = (what, prop, from, to, duration, start) => tl.add("#part " + what, { [prop]: { from, to,
  ease: steps(Math.abs(to - from)) }, duration }, at + start)
const show = (what, start, test) => tl.set("#part " + what, { opacity: (_, n) => +test(n) }, at + start)
go(".hero", "translateX", 14, 126, 2400, 0)
go(".far", "translateX", 0, -8, 2400, 0)
go(".near", "translateX", 0, -20, 2400, 0)
many(20, (i) => show(".pose", i * 125, (n) => n === i % 2))
show(".digit", 0, (n) => !n)
many(3, (i) => { const hit = 600 + i * 686, gem = `.drops g:nth-child(${i + 1}) .drop`
  go(".hero", "translateY", 62, 46, 200, hit - 200)
  go(".hero", "translateY", 46, 62, 200, hit)
  go(gem, "translateY", 0, -7, 160, hit)
  show(gem, hit + 200, () => false)
  show(".digit", hit + 200, (n) => n === i + 1) })
many(4, (i) => go("#part-l" + i, "translateY", -34, 0, 340, 1650 + i * 80))
many(4, (i) => show(".title", 2350 + i * 100, () => i % 2))
</script>
