title: Isometric
summary: Tidy blocks that build a small working world
group: 3D
best: Processes, deliveries, how a system fits together
try: Show in 20 seconds how a letter travels: postbox, sorting centre, night train, local post office, front door.

A small world seen from one fixed angle, where every part shows how something works.
Colour: one pale background such as #cdeee0 and three or four strong colours. Every object uses exactly three tones of its colour: light on top, middle on the left, dark on the right. Never let the light change side.
Drawing: use one projection for everything. x runs down-right, y runs down-left, z goes straight up: screen x = (x - y) * 0.866, screen y = (x + y) * 0.5 - z. Draw faces in SVG with a matrix, back to front. No perspective, no gradients and no outlines. Give small things such as vans, people and parcels a flat shadow so they stand on the ground.
Type: Outfit 900 at 110 to 140px, flat on the screen in a free corner, never tilted onto a wall.
Layout: one platform fills at least two thirds of the frame. Measure the tallest thing at its full height: every roof stays 60px inside the frame, and nothing passes behind the title. In a vertical frame, stack two or three platforms and join them.
Motion: things move only along the three axes. Blocks grow out of the ground, their walls stretching while the roof rides up, 60 to 150ms apart. Then one object travels through the scene and explains the order of the steps. For the next step, slide the whole world along an axis.

Run `looks show Isometric` first: it prints how this look moves, with code. A working example is in the studio kit at looks/Isometric/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
