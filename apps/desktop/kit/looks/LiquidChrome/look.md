title: Liquid chrome
summary: Molten metal over huge flat type
group: 3D
best: Music, nightlife, fashion drops
try: Make an 8 second poster for a club night called Mercury. Friday, doors at 10.

A blob of mirror-bright metal swims in front of a poster. Loud, glossy and a little strange.
Colour: one saturated flat background such as #ff4fa3, near-black type #16040f and silver. The metal picks up the background in its lower half. No second bright colour.
Metal: a Three.js material with metalness 1 and roughness below 0.06. Metal is only what it reflects, so build a small studio scene and turn it into the environment with PMREMGenerator: a white-to-blue sky, a hard dark horizon, the page colour below and two or three bright strips.
Form: a sphere pushed around by a few slow sine waves of direction and time, with normals worked out from the same function. Add two or three small drops. If the subject has a simple shape, such as a star, a heart or a letter, make that from the metal.
Type: Archivo Black, 500px and up, tight and flat, filling the frame behind the metal. The metal may cover parts of letters, but every word must stay readable. Mark such words with data-layout-allow-occlusion, so the check knows that it is meant.
Motion: the metal swells out of nothing with one soft overshoot, then keeps flowing and turning slowly. Type slides in from opposite sides in about a second and drifts a little. To change scene, let the metal grow until it covers the frame.

Run `looks show LiquidChrome` first: it prints how this look moves, with code. A working example is in the studio kit at looks/LiquidChrome/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
