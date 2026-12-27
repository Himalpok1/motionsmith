title: Low-poly island
summary: A tiny faceted world that turns in the light
group: 3D
best: Travel, games, climate, places
try: Show one day on a small island in 15 seconds: sunrise, noon, storm and stars.

A small world floating in plain colour, built from few large triangles with Three.js.
Colour: a soft sky such as #ffe3c4 or #bfe6f2, and a natural palette of 5 to 7 flat tones: grass #7fb552, dark green #3f7d4e, rock #8d8279, sand #f0d39a, water #3aa6b9, snow #ffffff.
Form: use flat shading on every mesh and nudge corners with seeded noise, so no two faces match. Trees are stacked cones, rocks are rough icosahedra and houses are boxes with a prism. The whole scene sits on one island with an earthy underside.
Light: one warm low sun with real shadows and a cool sky fill. The angle of the sun tells the time of day.
Type: Outfit 700 as HTML text beside the island, in a dark tone of the sky colour.
Motion: the island turns slowly the whole time. Things grow out of the ground with a small overshoot, 40 to 80ms apart from the centre outwards. Water moves by shifting its corners on a slow sine. Clouds drift. The camera stays level and keeps its distance.

Run `looks show LowPoly` first: it prints how this look moves, with code. A working example is in the studio kit at looks/LowPoly/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
