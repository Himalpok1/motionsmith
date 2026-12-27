# Cast Rapid

An open source Mac app for making motion graphics and editing footage by describing what you want. Choose who does the work: a model running on your Mac, any API you have a key for, or the Claude Code or Codex plan you already pay for.

![The motion looks in Cast Rapid](docs/motionsmith.jpg)

- **Start from a prompt.** Ask for a title, an explainer, a chart or a 3D scene. No footage needed.
- **Start from footage.** Cut, caption and add graphics to your own video, then adjust it in a timeline.
- **Pick a look.** Type `#` to use one of 40 motion looks, from a chalkboard to liquid chrome, or save your own. **Try an example** fills in a prompt for you.
- **Start with a storyboard.** Approve the script and scenes, pick a voice, and the graphics land on the words. Five voice models run on your Mac for free, or connect ElevenLabs, Gemini, Cartesia or Deepgram with your own key. Set the delivery, pauses and pronunciation, and give scenes their own speaker.
- **Pick a format.** Ten recipes for whole videos. Turn a website into a promo, explain a topic with a narrator, add B-roll to a talking video, or cut your clips to a song with every change on a beat.
- **Use ready-made shots.** 42 scenes, from titles and charts to phone screens and end cards, take your words, colours and font.
- **Add effects to footage.** 16 effects find you in the shot, put words behind you and keep graphics off your face.
- **Use it from an iPhone.** Pair the companion app and make, change and share videos while your Mac does the work. The companion app isn’t publicly available yet.
- **Keep your files.** Projects, footage and drafts are folders on your Mac.

![Four frames: a heat pump diagram, a paper-cut explainer of liquid turning to gas, a bar chart and a stack of 3D toy blocks](docs/examples.jpg)

Each of these came from one prompt with no hand editing. Codex made the top right one. A 35B Qwen model running on a Mac made the others, each in 2 to 7 minutes.

## Choose a model

Open **Set up Cast Rapid** and pick one. You can switch at any time, even between messages.

| | What it uses | What you need |
| --- | --- | --- |
| **Local** | A model on your Mac or network | Ollama, LM Studio, llama.cpp, vLLM or similar |
| **Custom API** | Any OpenAI or Anthropic compatible service | An address and an API key |
| **Claude Code** or **Codex** | The plan you’re signed in to | The CLI, installed and signed in |

Servers running on your Mac appear by themselves. **Test** checks whether a model can edit files and see images. Models that can’t use tools can’t edit videos. Models that can’t see images can edit but can’t check their own frames.

API keys are encrypted with a key in the Mac Keychain and are only sent to the address you entered. Cast Rapid works without an account and has no tracking. Only [sharing a style](docs/guide.md#share-a-style) needs a GitHub sign-in, and only what you choose to share goes to castrapid.com. Your prompts and the files an agent reads go to the model you choose.

Cast Rapid runs the `claude` and `codex` programs you installed. It never asks for or stores those sign-ins. Whether your plan covers this is up to its provider, so check their terms before you rely on it.

## Permissions

By default, agents edit videos and run routine commands, and ask about risky ones. With a local or custom API, Cast Rapid asks before every command and keeps commands from writing outside the video. Change this in **Settings → Agents**.

## Build it

You need a Mac with Bun, Node.js 22.19 or later, FFmpeg and Xcode 26 or later.

```sh
bun install --frozen-lockfile
bun run dev
```

Use `bun run build` and `bun run start` for a production build. `bun run package:mac` makes an app and a disk image in `release/`. It also needs uv, CMake and pkg-config.

The first export uses Google Chrome if you have it, or downloads a renderer.

## Test it

```sh
bun run lint
bun run typecheck
bun run test:desktop
```

The app tests run hidden in a temporary profile. They never contact a model or read your Keychain. Set `CHOP_SHOTS` to an existing folder to save screenshots.

## Make it yours

- Name, bundle ID and update feed: `apps/desktop/brand.cjs`. The app was called Motionsmith first, and its folders, Keychain entry and IDs still are, so saved work carries over
- Icon: `apps/desktop/native/Motionsmith.icon`
- What agents know about motion design: `apps/desktop/kit/PLAYBOOK.md` and `FOOTAGE.md`
- Formats: write the recipe in `apps/desktop/kit/formats`, list it in `formats.cjs`, and add an example to `kit-previews.mjs`
- Shots: draw it in `apps/desktop/kit/lib/shots.js`, describe it in `kit/shots/shots.json`, then run `node kit-previews.mjs YourShot` in `apps/desktop`
- Effects: draw it in `apps/desktop/kit/lib/effects.js`, describe it in `kit/effects/effects.json`, then run `node kit-previews.mjs YourEffect` in `apps/desktop`
- Looks: add a folder to `apps/desktop/kit/looks`, then run `node kit-previews.mjs YourLook` in `apps/desktop`

The [user guide](docs/guide.md) covers the rest of the app.

## Licence

[AGPL-3.0](LICENSE). Cast Rapid is a modified version of [Chop](https://github.com/ReedG20/chop) by Reed Grenager. See [NOTICE.md](NOTICE.md) for the changes and everything else it includes. Videos you make are yours.
