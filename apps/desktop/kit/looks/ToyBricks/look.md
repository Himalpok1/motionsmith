title: Toy bricks
summary: Plastic bricks drop in and click into a model
group: 3D
best: Building something step by step
try: Build a small house from toy bricks in 12 seconds: walls, door, roof, then the words Moving day.

Interlocking toy bricks, rendered with Three.js. Something is built, piece by piece.
Colour: a bright plain ground such as #7fd0ff or #ffe07a, and five plastic colours: red #e3342f, yellow #ffc21a, blue #1f6fe0, green #28a745 and white. No brand names or logos on the studs.
Form: work on one grid. A cell is 1 by 1, a brick is 1.2 high, a stud is a cylinder with a radius of 0.3 and a height of 0.2. Leave a gap of 0.02 between bricks so edges show. Use instanced meshes when there are more than a few hundred.
Material: roughness 0.35, no metal, with a crisp key light and real shadows. Slight bevels catch the light.
Type: Nunito 900 as HTML text over the canvas, or letters built from flat bricks when they are short.
Motion: bricks fall straight down from just above and stop dead with a tiny squash of 4 percent, bottom rows first, 30 to 60ms apart. Never let a brick float without support. The camera turns slowly around the model, 15 to 25 degrees in a shot. To change the scene, the model comes apart upwards in the reverse order.

Run `looks show ToyBricks` first: it prints how this look moves, with code. A working example is in the studio kit at looks/ToyBricks/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
