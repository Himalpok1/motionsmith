title: Trail map
summary: A route that draws itself across the land
group: Drawn
best: Trips, history, routes and places
try: Show a three-day walk across made-up land in 15 seconds: Harbour, Pine ridge, Old lighthouse.

A hiking map that comes alive. For journeys, places, history and anything that goes from here to there.
Land: one height function painted once onto a canvas: a tint for each band of height, thin contour lines with every fourth one heavier, and soft light from the upper left. Paint it larger than the frame, so the camera has room.
Colour: water #8fc3cf, then greens, sands and browns up to a pale summit. One signal colour, #e2431e, only for the route. Dark green #23302a for type.
Truth: for a real place, draw the shapes the user gives you, or say clearly that the land is made up. Never invent borders, distances or place names. Use only stops the user named.
Type: Inter 700. The title sits on a solid block at the edge, at least 100px. Place names are 44 to 50px with a pale outline so they stay readable over lines.
Motion: the camera starts close to the first stop and pulls out as the journey goes on. The line, the traveller at its tip and the camera share one time and one easing, so they never come apart. A stop pops up when the traveller reaches it. Move at one steady walking pace with a pause at each stop. End with the whole route in view.

Run `looks show TrailMap` first: it prints how this look moves, with code. A working example is in the studio kit at looks/TrailMap/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
