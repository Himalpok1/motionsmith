# Motion graphics playbook

How to make a motion graphics video that looks designed. Read it once before you start, then work through the steps in order. `KIT` below means the folder this file is in.

## 1. Decide before you build

Write `edit/plan.md` with:

- **Point:** the one thing the viewer should remember, in one sentence.
- **Look:** a named look in `KIT/looks/` or the user's style. Read its `look.md` and `example.html`. If nobody chose one, pick the look that suits the subject and say which one you picked. Write down 3 to 5 colours, 1 or 2 fonts, and the kind of movement.
- **Shots:** a table with start, end, what is on screen, the exact words, what moves, and how it leads into the next shot.

Rules for the plan:

- Default to 1920 × 1080 unless the user or the video says otherwise. Use 1080 × 1920 for vertical.
- One idea per shot. Shots last 1.5 to 4 seconds. Give text at least 0.3 seconds per word on screen, and no less than 1 second.
- Each shot needs a different composition from the one before it: change scale, side, density or colour.
- Use the user's facts only. Never invent numbers, quotes, logos, customers or features. Ask, or leave them out.
- Plan the ending: hold the last frame for at least 1 second.

If the user asked only for a plan, or the video is longer than 60 seconds, show the plan and wait. Otherwise build it.

## 2. Build

Everything lives in `index.html`. Put helper files in `edit/`. Copy the libraries you need:

- `KIT/lib/anime.umd.min.js` and `KIT/lib/motion.js` to `edit/lib/` for all animation.
- For 3D, also `scene3d.js`, `three.module.js`, `three.core.js`, `three.pass.js` and `spark.module.min.js`.

Start from this skeleton:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        margin: 0;
      }
      #root {
        position: relative;
        width: 1920px;
        height: 1080px;
        overflow: hidden;
        background: #f3efe6;
      }
      .clip {
        position: absolute;
        inset: 0;
      }
      #title {
        position: absolute;
        left: 120px;
        top: 400px;
        margin: 0;
        font: 900 200px/1 Inter;
        color: #111;
      }
    </style>
  </head>
  <body>
    <div
      id="root"
      data-composition-id="root"
      data-width="1920"
      data-height="1080"
      data-start="0"
      data-duration="6"
    >
      <section
        class="clip"
        id="opening"
        data-start="0"
        data-duration="3"
        data-track-index="0"
      >
        <h1 id="title">Hello</h1>
      </section>
      <section
        class="clip"
        id="ending"
        data-start="3"
        data-duration="3"
        data-track-index="0"
      ></section>
    </div>
    <script src="edit/lib/anime.umd.min.js"></script>
    <script src="edit/lib/motion.js"></script>
    <script>
      const { createTimeline, stagger, svg } = anime
      const tl = createTimeline({
        autoplay: false,
        defaults: { ease: "outExpo", duration: 700 },
      })
      tl.add("#title", { y: [80, 0], opacity: [0.2, 1] }, 0).add(
        "#title",
        { x: -1900, ease: "inQuart", duration: 500 },
        2500
      )
      window.__timelines = { root: motion(tl) }
    </script>
  </body>
</html>
```

What must be true:

- The last argument of `tl.add` is the time in **milliseconds** from the start of the video. `data-start` and `data-duration` are in **seconds**.
- Use one timeline for the whole video, and call `motion(tl)` last, after every `tl.add`.
- Every shot is a `.clip` with an id, `data-start`, `data-duration` and `data-track-index`. Clips that overlap in time need different track indexes.
- Never use `Math.random()`, `Date`, `setTimeout`, `setInterval`, `requestAnimationFrame` or CSS hover. Frames are drawn out of order. For random values use `const random = seeded(7)`.
- Animate `x`, `y`, `scale`, `rotate`, `opacity`, `clipPath` and stroke drawing. Don't animate `width`, `left` or `font-size`.
- `[from, to]` sets the start value. Elements take their first value from time 0, so nothing shows before its entrance.
- Don't let two tweens change the same property of one element at the same time.
- These fonts work by name: Inter, Montserrat, Outfit, Nunito, Oswald, League Gothic, Archivo Black, Space Mono, IBM Plex Mono, JetBrains Mono, EB Garamond, Playfair Display, Poppins, Roboto. Use weights 400, 700 and 900 (Oswald, EB Garamond and the mono fonts have 400 and 700, League Gothic and Archivo Black only 400). Any other font needs `@font-face` with a file in `edit/`.

Useful moves:

```js
tl.add(
  svg.createDrawable("#line"),
  { draw: ["0 0", "0 1"], ease: "inOutQuad" },
  400
) // draw a path
tl.add(".word span", { y: ["110%", "0%"], delay: stagger(60) }, 800) // words out of a mask (parent overflow: hidden)
tl.add("#card", { scale: [1.3, 1], duration: 220, ease: "outQuart" }, 1200) // a hit
const n = { value: 0 }
tl.add(
  n,
  { value: 84, onUpdate: () => (label.textContent = Math.round(n.value)) },
  1500
) // count up
```

Give a text mask `padding: 0.08em 0.12em; margin: -0.08em -0.12em`. Tight letter spacing makes the box narrower than the letters, so without it the last letter loses its right edge.

### 3D and point clouds

Put a `<canvas>` with fixed `width` and `height` in a clip. Add the import map once, before the first module script:

```html
<script type="importmap">
  {
    "imports": {
      "three": "./edit/lib/three.module.js",
      "three/addons/postprocessing/Pass.js": "./edit/lib/three.pass.js",
      "spark": "./edit/lib/spark.module.min.js"
    }
  }
</script>
<script type="module">
  import { scene3d } from "./edit/lib/scene3d.js"
  scene3d(
    document.querySelector("#stage"),
    ({ THREE, scene, camera, renderer }) => {
      // build the scene once
      return (time) => {
        /* place everything from time, in seconds */
      }
    },
    { start: 0, fov: 40, background: "#0b0d12" }
  )
</script>
```

`start` is the clip's `data-start`. Never start a render loop. For scans and splats pass `splats: true` and read `KIT/looks/PointCloud/example.html`. For solid objects read `KIT/looks/SoftClay/example.html`.

## 3. Craft

- **Hierarchy:** one element is clearly the largest. Headlines are at least 90px at 1080p, supporting text at least 32px.
- **Space:** keep text 100px from the edges. Fill the frame with confidence: a small centred block on an empty background looks unfinished.
- **Timing:** entrances take 0.4 to 0.9s and ease out. Exits take 0.2 to 0.5s and ease in. Stagger related items by 40 to 90ms. Overlap moves, so one starts before the last one ends.
- **Stillness:** let things settle. Constant wobble on everything reads as noise.
- **Transitions:** carry something across the cut: a shape that grows to fill the frame, a shared direction, a matching position. Use a fade only when it means something.
- **Frame 0 is the thumbnail.** Have the title or main image already partly visible.
- **Avoid the generic look:** purple gradients on dark backgrounds, three equal cards in a row, glowing orbs, emoji as icons, everything centred, everything fading up. Choose something that belongs to this subject.

## 4. Sound

Sound effects make motion feel solid. They are in `KIT/sfx/`: whoosh, transition, impact, pop, click, tick, ding, riser, glitch, typing, ui-blip and ambience. `KIT/sfx/kit/` has a good default whoosh, impact, pop, click, tick and riser. Copy the ones you use to `edit/sfx/` and place them so the sound's peak lands on the visual hit:

```html
<audio
  id="hit"
  src="edit/sfx/impact.ogg"
  data-start="1.15"
  data-duration="1.2"
  data-track-index="10"
  data-volume="0.5"
></audio>
```

- Put `<audio>` directly inside `#root`, with its own id and track index.
- Use 3 to 8 sounds in 15 seconds, on the moments that matter. Not every movement needs one.
- Keep effects between 0.2 and 0.6 volume, lower under a voice. Don't repeat the same file twice in a row.
- All of these sounds are CC0. Don't download music. If the user wants music, ask them for a file.

## 5. Check, look, fix

1. Check the composition: use the check_composition tool, or run `hyperframes check . --json`. Fix every error. You can ignore `nested_structure_needs_subcomposition`.
2. Look at real frames: use the look_at_frames tool, or run `hyperframes snapshot . --at 0,1.2,2.8 --no-end -o edit/frames` and open the images. Include the first frame, the middle of each shot, a moment inside each transition, and the last frame.
3. Judge them like a demanding art director. Is anything cut off, overlapping, too small, low in contrast, empty or misaligned? Do two shots look the same? Does it match the look you chose?
4. Name the three weakest things and fix them. Look again. Stop when what is left is a matter of taste.

If you can't view images, say so in your reply and rely on the check.

Reply with what the video shows, the look you used, its length, and anything the user still needs to supply. Don't claim you checked something you didn't.
