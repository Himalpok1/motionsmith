# Editing the user's own footage

Read this before cutting, captioning or putting graphics on real video. `KIT` means the folder this file is in. For the graphics themselves, `KIT/PLAYBOOK.md` has the skeleton, animation library and checks.

## Know the footage first

1. Run `ffprobe` on each source for its length, size, frame rate and audio.
2. Look at frames from the start, middle and end. Note where the speaker's face is, where the empty space is, and any text already burned in.
3. If someone speaks, read the words. Use the read_speech tool if you have it. Otherwise run `speech read assets/clip.mp4` in the video's folder (the program is on your PATH, or at `KIT/bin/speech`). It prints every line with its times, then the pauses, filler words and lines said twice, and saves every word in `Transcripts/clip.mp4.json`. It covers English and 24 other European languages and finds the language itself.
4. For another language, such as Japanese or Hindi, run `hyperframes transcribe assets/clip.mp4 --engine whisper --model small --language ja --json`. Those times hide pauses and can be a second off, so check each cut against `ffmpeg -af silencedetect`.

Never change the original files in `assets/`.

## Cutting

- Work from words. Cut in the gap between words, leaving about 0.05s before the first word and 0.12s after the last.
- When asked to tighten or clean up a talking video, remove false starts, repeats, filler words and pauses over 0.6s. `speech read` lists them with their times. It also lists sounds with no word, which are often an “uh” the transcript missed: cut those too, unless one is a laugh or a reaction. Shorten a pause to about 0.2s instead of closing it. Keep the pauses that carry meaning, and a repeat that is meant, such as "very, very".
- Write the list of source ranges you keep before you write any HTML. Work out each clip's start by adding up the lengths before it, with a small script, never in your head.
- Hide a jump cut by changing the framing: go between 100% and 112% scale, or cover it with another shot or a graphic.
- Let audio lead or trail a cut by 0.1 to 0.3s when you change subject.
- Check that each clip's source range stays inside the real length of the file.
- To cut out something you can see, such as a wrong shot, find both of its edges first. `ffmpeg -i assets/clip.mp4 -vf "select='gt(scene,0.3)',showinfo" -fps_mode vfr -f null -` prints the time of every hard cut as `pts_time`. Then look at one frame 0.1s before and one 0.1s after each edge. Two frames that differ only prove that the change is somewhere between them.
- Remove only what the user asked for. Everything else in the source stays. Before you finish, add up the lengths: source minus what you removed must equal the new length.

A cut clip:

```html
<video
  id="take-2"
  class="clip"
  src="assets/clip.mp4"
  data-start="4.2"
  data-duration="6.1"
  data-media-start="12.35"
  data-track-index="0"
  muted
  playsinline
></video>
<audio
  id="take-2-sound"
  src="assets/clip.mp4"
  data-start="4.2"
  data-duration="6.1"
  data-media-start="12.35"
  data-track-index="10"
></audio>
```

Give every piece its own `<video>` and `<audio>` from the original file, as here. Don't join the voice into a new sound file: the user could no longer cut it by word or move it in the app. `data-media-start` is where to begin inside the source file. Follow the way existing clips in the composition are written.

## Captions

- Group words by meaning: 2 to 3 words for fast edits, 3 to 5 for conversation. Break at a pause or the end of a sentence.
- Take every start and end from the transcript. Never estimate them.
- One group on screen at a time. Each is a plain text `.clip` with its own id and timing, so the user can edit it in the app.
- Keep them off faces. In landscape place them 80 to 120px from the bottom. In vertical 1080 × 1920 keep their lower edge above y = 1250, clear of the buttons apps draw over video.
- Use one clear style: a bold sans at 56 to 84px, with a dark shadow or a solid shape behind it. Emphasise at most one word in a group, with colour.
- Read them against the audio. Fix names and terms the transcript got wrong.

## Graphics on footage

- Add a graphic when it helps: a name, a number being said, a list, a place, a comparison, a step. Aim for one every 5 to 10 seconds.
- Bring it in within 0.2s of the word it belongs to. Keep it up long enough to read twice.
- Text needs a calm, plain background: sky, a wall, a blurred area. Don't put it across a horizon, flowers, faces or anything else with edges. Move the text first, and add a soft shadow or a dark gradient behind it only if that isn't enough.
- Place it in the empty side of the frame. If there isn't one, move the footage: scale it to 60% and slide it aside, then put it back.
- Lower thirds: name large, role smaller, near the lower left, for 3 to 4 seconds.
- Put graphics on a higher track index than the footage. Keep one set of colours and fonts across the whole video.
- For anything that sits behind the speaker, circles them or follows their face, use a ready-made effect.

## Ready-made effects

Sixteen effects find the person, keep graphics off their face and match the export. Use one instead of building the same thing by hand. If you have an add_effect tool, use that. Otherwise run this in the video's folder. The program is on your PATH, or at `KIT/bin/effects`:

```sh
effects list
effects add BehindWord --at 4.2 --for 2.5 --text "FOCUS"
effects add TickList --at 9 --text "Write the hook|Film one take" --title "Before you post"
effects remove behind-word-1
```

- It uses the Mac's own person detection, which a sandbox blocks. In a sandbox, ask to run `effects add` outside it from the start. It only writes to the video's `edit/` folder and `index.html`.
- Finish cutting first. Then add effects, because each one is placed at a time in the video.
- Start on the word it belongs to, from the transcript. Use the speaker's own words and numbers.
- One effect at a time, and about one every 5 to 10 seconds. Mix quiet ones (NameTag, SlowPush, TickList) with loud ones (BehindWord, PosterPop, Stamp). Don't use the same one twice in a row.
- Pass `--accent "#rrggbb"` so effects share the video's colours.
- To change the words or length, edit the element's text or `data-duration`. Adding again with `--id` replaces an effect, which you also need to do if it now covers footage it didn't cover before.
- Don't animate the footage's own `transform` or `filter` while an effect is on it.
- It works on people, and on a product or drawn character when there is no person. Look at frames in the middle of each effect. If the cutout is poor, choose one that doesn't need it, such as TickList, ChatPop, Stamp or NameTag.

## Sound

- The voice comes first. Keep music 18 to 24 dB below it (a volume of about 0.08 to 0.12), and effects under 0.4.
- Fade audio by 0.03s at each cut to avoid clicks.

## Before you reply

Follow step 5 of the playbook. Also look at the frames on both sides of every cut, and one frame inside every caption group. Then tell the user what you cut, with times, so they can ask for anything back.
