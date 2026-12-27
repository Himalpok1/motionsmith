do: Shapes turn 90 degrees around a corner of their own cell, then lock.
do: Build on one grid of square cells. Every shape fills whole cells.
do: Only circles, squares, triangles and quarter circles, one flat colour each.
do: 0.4 to 0.6s on inOutQuart, one after another, like a mechanism.
do: Other moves: grow from an edge, or slide exactly one cell.
do: Rest on the finished pattern for 1s. Keep one area empty for the words.
never: Fades, shadows, texture, loose shapes off the grid, or capital letters.
check: Early stills show shapes tilted at a cell corner. Later, cells are full.
bg: #f2e8d5
ink: #17161a
accent: #d8352a
font: Outfit

<style>
#part { background: #f2e8d5; font: 700 220px/240px Outfit; letter-spacing: -.05em; color: #17161a; }
#part .grid { position: absolute; left: 0; top: 360px; }
#part h1 { position: absolute; left: 60px; top: 50px; height: 270px; margin: 0; overflow: hidden;
  font: inherit; }
#part h1 span { display: block; }
#part .bar { position: absolute; left: 0; top: 840px; width: 720px; height: 240px; overflow: hidden; }
#part .bar i { position: absolute; inset: 0; background: #17161a; transform-origin: left; }
#part .bar b { position: absolute; left: 64px; font-size: 92px; letter-spacing: -.03em; color: #f2e8d5; }
</style>
<h1><span>jazz on the roof</span></h1>
<svg class="grid" width="1920" height="720"></svg>
<div class="bar"><i></i><b>friday at nine</b></div>
<script>
// Each path is drawn in a 1 x 1 cell and hangs from its corner 0,0.
const shapes = {
  quarter: "M0 0H1A1 1 0 0 1 0 1Z", triangle: "M0 0H1L0 1Z", half: "M0 0H1V.5H0Z",
  circle: "M0 .5A.5 .5 0 0 1 1 .5A.5 .5 0 0 1 0 .5Z",
}
const paper = "#f2e8d5", black = "#17161a", red = "#d8352a", blue = "#1f4e9e", yellow = "#f0b323"
// column, row, size in cells, ground, shape, its colour, corner it turns on (0 to 3, clockwise)
const tiles = [
  [0, 0, 2, yellow, "quarter", blue, 3], [2, 0, 1, blue, "circle", paper, 0],
  [2, 1, 1, paper, "quarter", red, 1], [3, 0, 1, red, "quarter", yellow, 2],
  [3, 1, 1, black, "half", paper, 2], [3, 2, 1, yellow, "triangle", red, 0],
  [4, 0, 2, red, "quarter", blue, 0], [4, 2, 1, paper, "circle", black, 1],
  [5, 2, 1, blue, "quarter", paper, 2], [6, 0, 1, paper, "triangle", red, 1],
  [7, 0, 1, blue, "circle", yellow, 2], [6, 1, 2, black, "quarter", yellow, 2],
]
// A nested svg clips to its cell, so a shape swings in without covering its neighbours.
document.querySelector("#part .grid").innerHTML = tiles.map(([x, y, size, ground, shape, colour, corner]) =>
  `<svg x="${x * 240}" y="${y * 240}" width="${size * 240}" height="${size * 240}" viewBox="0 0 1 1">
  <path class="ground" d="M0 0H1V1H0Z" fill="${ground}"/>
  <g transform="translate(${[0, 1, 1, 0][corner]} ${[0, 0, 1, 1][corner]}) rotate(${corner * 90})">
  <path class="shape" d="${shapes[shape]}" fill="${colour}"/></g></svg>`).join("")
const gear = { duration: 500, ease: "inOutQuart" }
tl.add("#part .shape", { rotate: (_, i) => [Math.max(-90, i * -18), 0], ...gear,
  delay: (_, i) => Math.max(0, i * 130 - 200) }, at)
  .add("#part .ground", { scaleX: (_, i) => [i < 6 ? 1 : 0, 1], ...gear,
    delay: (_, i) => Math.max(0, i * 130 - 600) }, at)
  .add("#part h1 span", { y: [120, 0], ...gear }, at)
  .add("#part .bar i", { scaleX: [0, 1], ...gear }, at + 1300)
  .add("#part .bar b", { y: [240, 0], ...gear }, at + 1700)
</script>
