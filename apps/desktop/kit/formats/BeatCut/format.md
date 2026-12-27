title: Cut to the beat
summary: Cuts your clips and photos to a song, with every change on a beat
needs: A song and some clips or photos
start: Cut these to the music

Cut the user's clips and photos to their song.

**You need** a song and at least three clips or photos. If the song is missing, ask for the file and stop. Never download music or use another one. If the pictures are missing, ask for those.

**Look first.** Look at every photo, and at frames from the start, middle and end of every clip. Choose an order: the best picture goes where the song opens up, the second best goes first, and neighbours differ in size, place or colour. Leave out blurred, dark and repeated ones.

**Cut it** with the cut_to_beat tool, or in the video's folder (the program is on your PATH, or at KIT/bin/beats):

```sh
beats find assets/song.mp3
beats cut assets/song.mp3 assets/beach.jpg assets/surf.mov assets/dinner.jpg --length 20
```

It finds the beats and the loud part, holds pictures longer in calm parts, changes them faster in loud parts, and gives each one a small push on its beat. Leave out the pace unless the user asked for calm or fast. The length is 15 to 30 seconds unless they gave one. Don't work out beat times yourself, and don't move the cuts afterwards.

**Then make it theirs:**

- For each clip, choose the moment that shows the most movement and set `data-media-start` to it. Keep `data-start` and `data-duration`.
- If a face or the subject is cut off, set `object-position` on that picture.
- An opening title of 1 to 4 words on the first bar, and an ending on the last bar, with ready-made shots at the exact bar times you were given. Use the user's words. If they gave none, use the place, the date or the event that you can see or that they mentioned, or leave the title out.
- A ready-made title hides the picture under it. To keep the picture in view, write the title yourself: one large line of text above the cuts, with enough contrast. Don't restyle a ready-made shot from outside.
- At most one more line of text, where the song opens up. The pictures are the point.
- Sound of the clips stays off, unless the user asks for it. No sound effects: the song is the sound.
- One or two transitions at most. A hard cut on the beat is the style.

**Check** one frame of every cut. Then tell the user the length, which part of the song you used, and that they can ask for calmer, faster, longer or another order.
