title: Exploded view
summary: A product comes apart in the air and names its parts
group: 3D
best: How a product works, what is inside
try: Take a mechanical keyboard switch apart in 12 seconds and name its five parts.

A product opened up in mid air, rendered with Three.js, like the best page of a manual.
Colour: a calm studio backdrop such as #e9ebee or #15181d, honest material colours, and one accent such as #ff6a2b for the part being explained.
Form: build each part separately with real thickness and bevels, and keep them on one shared axis. Use the true number and order of parts. If you don't know them, ask, or say that the drawing is simplified.
Light: a large soft key, a rim light to separate dark parts, and a floor shadow that fades as the parts rise.
Labels: Inter 700, at least 32px at 1080p, all in one column, joined to their part by a thin level line. Take the anchor points from the camera projection, so they stay attached.
Motion: the closed product turns slowly for a second. Then the parts separate along the axis at the same moment, each to its own distance, on inOutQuint over 1.1s. Lines draw and labels follow from top to bottom. While a part is named, the others dim slightly. At the end everything closes again with a firm stop.

Run `looks show ExplodedView` first: it prints how this look moves, with code. A working example is in the studio kit at looks/ExplodedView/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
