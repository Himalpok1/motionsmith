# Editing the user's own footage

Read this before cutting, captioning or putting graphics on real video. `KIT` means the folder this file is in. For the graphics themselves, `KIT/PLAYBOOK.md` has the skeleton, animation library and checks.

## Know the footage first

1. Run `ffprobe` on each source for its length, size, frame rate and audio.
2. Look at frames from the start, middle and end. Note where the speaker's face is, where the empty space is, and any text already burned in.
3. If there is speech, use the video's `Transcripts/*.json`. If there is none, the user can transcribe the clip in the app, or you can run `hyperframes transcribe assets/clip.mp4 --model small.en --json`. Use `--model small --language <code>` for other languages: the English model translates instead of transcribing. The first run downloads the speech model.

Never change the original files in `assets/`.

## Cutting

- Work from words. Cut in the gap between words, leaving about 0.05s before the first word and 0.12s after the last.
- Remove false starts, repeats and pauses over 0.6s. Keep the pauses that carry meaning.
- Hide a jump cut by changing the framing: go between 100% and 112% scale, or cover it with another shot or a graphic.
- Let audio lead or trail a cut by 0.1 to 0.3s when you change subject.
- Check that each clip's source range stays inside the real length of the file.
- To cut out something you can see, such as a wrong shot, find both of its edges first. `ffmpeg -i assets/clip.mp4 -vf "select='gt(scene,0.3)',showinfo" -fps_mode vfr -f null -` prints the time of every hard cut as `pts_time`. Then look at one frame 0.1s before and one 0.1s after each edge. Two frames that differ only prove that the change is somewhere between them.
- Remove only what the user asked for. Everything else in the source stays. Before you finish, add up the lengths: source minus what you removed must equal the new length.

A cut clip:

```html
<video id="take-2" class="clip" src="assets/clip.mp4" data-start="4.2" data-duration="6.1" data-media-start="12.35" data-track-index="0" muted playsinline></video>
<audio id="take-2-sound" src="assets/clip.mp4" data-start="4.2" data-duration="6.1" data-media-start="12.35" data-track-index="10"></audio>
```

`data-media-start` is where to begin inside the source file. Follow the way existing clips in the composition are written.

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
- For a graphic behind the speaker, `hyperframes remove-background` can make a cutout. It is slow and downloads a model, so ask first.

## Sound

- The voice comes first. Keep music 18 to 24 dB below it (a volume of about 0.08 to 0.12), and effects under 0.4.
- Fade audio by 0.03s at each cut to avoid clicks.

## Before you reply

Follow step 5 of the playbook. Also look at the frames on both sides of every cut, and one frame inside every caption group. Then tell the user what you cut, with times, so they can ask for anything back.
