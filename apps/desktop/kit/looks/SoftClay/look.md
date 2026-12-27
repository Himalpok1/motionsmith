title: Soft clay
summary: Rounded 3D objects with weight and bounce
group: 3D
best: Food, children, friendly products
try: Make a 10 second clip of a clay breakfast: an egg, a slice of toast and an orange drop in one after another, then the words Good morning.

Matte clay objects under soft studio light, rendered with Three.js.
Colour: a pastel background and three saturated clay colours, for example #ffd9c7 behind #ff6b4a, #3d6bff and #ffc53d.
Form: everything is rounded: spheres, capsules, tori and boxes with generous bevels. Objects are thick and simple. Use roughness around 0.75, no metal and no textures.
Light: one large soft key from the upper left, a hemisphere fill, a warm rim and real contact shadows on a floor that matches the background.
Type: Nunito 900 as large HTML text layered over the canvas, in the clay colour that stands out most from the background.
Motion: objects drop, squash and settle. Calculate position from time with a damped bounce, stretch on the way down and flatten on contact while keeping volume. Turn slowly afterwards. Hide each object until its drop starts, or its shadow gives it away. There is no physics engine: give every object its own landing place and check that none pass through each other or the floor. The camera moves on one slow arc.

Run `looks show SoftClay` first: it prints how this look moves, with code. A working example is in the studio kit at looks/SoftClay/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
