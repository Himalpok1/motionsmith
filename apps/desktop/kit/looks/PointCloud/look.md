title: Point cloud
summary: A form made of thousands of light points
group: 3D
best: Science, AI, music, big ideas
try: Make a 10 second clip where thousands of points gather into a spiral galaxy, turn slowly and drift apart.

Subjects are built from Gaussian splats, soft coloured points in real 3D, rendered with Spark and Three.js.
Colour: a deep background such as #060913. Points run through two or three related hues with a few bright accents.
Source: use the user's own .ply, .spz or .splat scan when they supply one, loaded from edit/. Otherwise build the form from code with SplatMesh and constructSplats.
Density: 20,000 to 80,000 points with scales between 0.006 and 0.03. Vary the size and opacity so edges dissolve.
Type: Inter 400, small and quiet, away from the form.
Motion: points gather from a loose cloud into the subject over 1.5 to 2s, hold while the camera orbits slowly, then drift apart. Animate splat positions from time and a fixed random value for each point. Never draw every frame from new random numbers.

Run `looks show PointCloud` first: it prints how this look moves, with code. A working example is in the studio kit at looks/PointCloud/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
