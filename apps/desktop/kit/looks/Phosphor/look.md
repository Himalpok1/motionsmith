title: Phosphor terminal
summary: Green screen type, scanlines, exact timing
group: Screen
best: Tech, code, space, mystery
try: Make a 12 second start-up screen for a space probe that checks its systems one by one and ends with Hello, Earth.

An old monochrome terminal. One phosphor colour on black and nothing else.
Colour: background #020a05, text #58ff9b, dim text at 45 percent. Amber #ffb84d is a fine alternative, never both.
Type: IBM Plex Mono or Space Mono, one size for text and one larger size for the key line. Align everything to character cells.
Screen: scanlines from a repeating gradient, a soft text glow, a slight vignette and rounded screen corners. Keep it readable: glow under 14px, scanlines under 25 percent.
Motion: text types on in whole characters at 24 to 40 per second with steps easing. A block cursor blinks at a steady half-second. New lines push older lines up by exactly one row. Progress bars fill in blocks. Change scene by clearing the screen. Never slide, scale or fade text.

Run `looks show Phosphor` first: it prints how this look moves, with code. A working example is in the studio kit at looks/Phosphor/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
