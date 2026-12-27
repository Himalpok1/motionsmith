title: Pixel quest
summary: A tiny game where every goal is a level
group: Screen
best: Games, habits, step-by-step challenges
try: Turn a morning into a 15 second game with three levels: get out of bed, make coffee, catch the bus.

A small side-scrolling game about the subject. Progress is something you can watch being collected.
Grid: draw everything on one 160 by 90 grid (90 by 160 for vertical) and show it enlarged with shape-rendering: crispEdges. Never mix pixel sizes, rotate a sprite or place one between two pixels.
Colour: at most ten flat colours for the whole video, for example #241b4b, #4a2f8a, #6a45b5, #45d19a, #ffd23f, #ff7a4d, #3fb6ff and #fff6e0, with a dark outline around anything that acts.
Sprites: write them as rows of letters, one letter for each pixel, 8 to 16 pixels wide. Design your own hero and objects for the subject. Never copy a character, item or level from a real game.
Type: headlines are built from blocks of the same grid with a one-pixel shadow. Longer text goes in a dark box in Space Mono 700 at 44px or more.
Motion: every move uses steps, one step for each pixel. A walk has two poses at 8 changes a second. Jumps are quick up and quick down. Layers in the distance scroll more slowly. When something is collected it hops 7 pixels and vanishes, and a counter goes up. Blink a finished title twice in hard cuts. No blur, fades or easing curves.

Run `looks show PixelQuest` first: it prints how this look moves, with code. A working example is in the studio kit at looks/PixelQuest/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
