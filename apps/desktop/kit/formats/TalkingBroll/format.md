title: B-roll for a talking video
summary: Covers what you say with graphics and pictures that arrive on the right word
needs: A video of someone talking
start: Add B-roll to my video

Add B-roll to a video of someone talking. The voice stays exactly as it is. Pictures cover it at the moments that need one.

**Start with the words.** If no video is attached, ask for one and stop. Read KIT/FOOTAGE.md, then the clip's transcript in `Transcripts/`. If there is none, make one as FOOTAGE.md describes. If `index.html` is still empty, put the whole clip in it first, with its sound. Don't cut the footage unless the user asks.

**Choose the moments.** Read the transcript and write `edit/broll.md`: a table with the start and end time, the exact words, and what will be on screen. Pick the moments where a picture says more than the face:

| When they say | Show |
|---|---|
| A number, price or percentage | BigCount, DotHundred, or BarRise if there are several |
| Steps or a list | StepPath, or the TickList effect beside them |
| This against that, before and after | VersusSplit |
| A date or a story over time | MilestoneLine |
| An app, a site or a search | PhoneTilt, BrowserScroll or SearchType |
| A thing, a place or a process | The user's own clip or photo, or a drawing you make for this sentence |
| The one line to remember | QuoteLight with their exact words, or the BehindWord effect |

**Rhythm:**

- One moment every 6 to 12 seconds, 2 to 4 seconds each. The speaker is on screen for at least half of the video.
- Leave the first 2 seconds and the last 2 seconds to the speaker. Stay on the face for jokes, feelings and promises.
- Mix it: about half full-frame, about half beside or behind the speaker with an effect. Never two of the same kind in a row.
- If the footage has jump cuts, put a full-frame picture over some of them. That hides the cut.

**Placing them:**

- Start full-frame pictures 0.1s before the word they belong to, and end them at a gap between words. Use the times in the transcript, never a guess.
- A ready-made shot with a start covers the footage: `shots add BigCount --text "84%|of orders" --at 12.4 --for 2.5 --no-sound`. With the add_shot tool, give `at`, `duration` and `sound: false`.
- For the user's own clip or photo, add it as a full-frame `.clip` above the footage with `object-fit: cover`. Mute clips. Move photos slowly.
- Every picture uses the same two or three colours and one font. Take them from the user's style, or from the room behind the speaker.
- Use their numbers and their words, as they said them. Add nothing they didn't say.
- Sound effects are rare and quiet, 0.15 or less. The voice always wins.

**Check** one frame inside every moment, and the frames just before and after it. Then tell the user each moment with its time and the words it covers, so they can ask for changes.
