title: Pop-up book
summary: A book opens and a paper scene stands up from the page
group: Hand-made
best: Children's stories, places, seasons
try: Tell the story of a fox who looks for the sea in 20 seconds, one pop-up page per place.

A real folded-paper book on a table, seen from slightly above.
Colour: a warm table #e9b872, cream pages #fff7e6 and flat paper colours such as #3f8f7a, #1f5a57, #f0714f and #f7c548.
Build: use CSS 3D with one perspective of about 1600px. The page lies flat (rotateX 62 to 68 degrees). Every scenery layer is hinged at its lower edge on the page and stands at its own depth. Keep at least four depths, and light the front of each layer a little more than the one behind it.
Shadows: each standing piece throws a soft shadow on the page that grows as it stands up.
Type: Nunito 900, printed on the front edge of the page or on a paper tab that stands up too.
Motion: the page arrives first. Then layers rise from the back to the front, 0.12s apart, from lying flat to upright with a small overshoot of 6 to 8 degrees, as stiff paper does. Small parts such as a sun or a bird pop last on a paper strip. To change scene, fold everything flat and turn the page.

Run `looks show PopUpBook` first: it prints how this look moves, with code. A working example is in the studio kit at looks/PopUpBook/example.html. Take the technique from them, then design a new composition for the actual subject instead of reusing its layout or words.
