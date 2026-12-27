title: App cards
summary: Tidy tiles of a modern app that assemble into one picture
group: Screen
best: Software, features, year in review
try: Show four things a habit tracker does in 12 seconds: streaks, reminders, a weekly chart and sharing.

The feature grid of a well made app, brought to life.
Colour: page #eceef3, white tiles, ink #14161c, and one lively accent such as #5b4bff. One or two tiles may be filled with the accent or with ink. Greys do the rest.
Layout: a grid of 4 by 3 cells with even gaps of 22 to 28px at 1080p. Tiles span one to four cells, so sizes differ clearly. Corners 36 to 44px. One tile is the hero and holds the main claim.
Tiles: each shows one thing working: a switch, a chart, a face, a number, a message. Build the real element at a large size. If the user has screenshots, crop them into tiles instead of inventing an interface.
Shadow: very soft and low, never dark.
Type: Inter 700 to 900, tight. Labels at least 34px at 1080p. No paragraph text.
Motion: tiles arrive from slightly below at 92 percent size, 60 to 80ms apart, on outExpo. Then each tile does its own small action in turn while the others rest. To go deeper, one tile grows to fill the frame. No spinning and no bouncing.

Run `looks show AppCards` first: it prints how this look moves, with code. A working example is in the studio kit at looks/AppCards/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
