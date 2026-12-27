# Notices

Cast Rapid (called Motionsmith until December 27, 2026) is a modified version of [Chop](https://github.com/ReedG20/chop) 0.1.2 (commit `51ac520`), copyright Reed Grenager and contributors. It was changed in December 2026. The whole work, including the changes, is licensed under the [GNU Affero General Public License v3.0](LICENSE).

If you share a copy, or let people use one over a network, you must offer them the complete source under the same licence and keep these notices.

Cast Rapid is not affiliated with or endorsed by Chop or its author. The Chop name, logo and app icon belong to Reed Grenager and are not used here.

## What changed

- New name, icon, bundle ID and library folder.
- Added local and custom API providers, with their own agent loop and tools.
- Added storyboards and voiceovers in `apps/desktop/storyboard.cjs`, `voice.cjs` and `native/Speak.swift`. They use the voices built into macOS, which Apple licenses for personal, non-commercial use, or models that people download, through `kokoro.cjs` and `voice-models.cjs`. `voice-cloud.cjs` uses cloud services with the person's own key. No voices are included.
- Added ten video formats in `apps/desktop/kit/formats`, with website capture in `site.cjs` and cutting to music in `beats.cjs`. They are original work on top of HyperFrames.
- Added 42 ready-made shots in `apps/desktop/kit/lib/shots.js`. They are original work.
- Added 16 effects for footage in `apps/desktop/kit/lib/effects.js` and a person finder in `apps/desktop/native/Subject.swift`. Both are original work.
- Added the studio kit in `apps/desktop/kit`: a playbook, a footage guide, 40 looks with examples, animation and 3D helpers, sound effects and fonts.
- Agents ask before risky commands by default. Chop gives them full access.
- Added a connection for a companion iPhone app in `apps/desktop/phone.cjs`, `phone-actions.cjs` and `progress.cjs`. They are original work. It is off by default.
- API keys in the environment no longer replace a signed-in Claude plan.
- Removed the Community service, accounts, export counting and Chop’s update feed.
- Added public style sharing in `apps/desktop/community.cjs`, with its own service in `server`. Both are original work and share nothing with Chop’s Community service.

## Included work

| Work | Used for | Licence |
| --- | --- | --- |
| [HyperFrames](https://github.com/heygen-com/hyperframes) | Preview, checks and rendering | Apache-2.0 |
| [anime.js](https://github.com/juliangarnier/anime) | Animation in the studio kit | MIT, `kit/lib/LICENSE-anime.txt` |
| [Three.js](https://github.com/mrdoob/three.js) | 3D in the studio kit | MIT, `kit/lib/LICENSE-three.txt` |
| [Spark](https://github.com/sparkjsdev/spark) | Gaussian splats in the studio kit | MIT, `kit/lib/LICENSE-spark.txt` |
| [motion-graphics](https://github.com/Barty-Bart/motion-graphics) by Barty-Bart | The sound effect collection | MIT. The sounds are CC0, `kit/sfx/LICENSES.md` |
| Fonts from [Fontsource](https://github.com/fontsource/font-files) | Text in the preview | OFL-1.1, `kit/fonts/LICENSES.md` |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Running the Kokoro voice model | MIT |
| [phonemizer.js](https://github.com/xenova/phonemizer.js) | Turning words into sounds for Kokoro | Apache-2.0. Contains [eSpeak NG](https://github.com/espeak-ng/espeak-ng), GPL-3.0-or-later |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | Running the Parakeet speech model and the downloaded voices | Apache-2.0 |
| [AI SDK](https://github.com/vercel/ai) | Talking to API providers | Apache-2.0 |

The app offers to download [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) in the files that [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT) publishes. It is not part of the app.

It also offers these voice models, in the files [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) publishes. None is part of the app:

- [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) by Supertone (OpenRAIL-M)
- [Pocket TTS](https://huggingface.co/kyutai/pocket-tts) by Kyutai (CC-BY-4.0), with [recordings donated by LibriVox readers](https://huggingface.co/kyutai/tts-voices) (CC0)
- [Kitten TTS Mini](https://huggingface.co/KittenML/kitten-tts-mini-0.8) by KittenML (Apache-2.0)
- [Piper](https://huggingface.co/rhasspy/piper-voices) voices Cori and Norman (MIT), made from public domain recordings

Transcribing downloads NVIDIA’s [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) (CC-BY-4.0) in the files [converted for sherpa-onnx](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8). It is not part of the app either.

Other dependencies keep the licences in their own packages. The packaged Mac app also includes FFmpeg, x264, whisper.cpp, yt-dlp and Python, with their sources and licences in `Contents/Resources/app/media`.

## Inspiration

These projects shaped the workflow. None of their code, prompts or text is included: [OpenMontage](https://github.com/OpenMontageInc/OpenMontage), [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft), [lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar), [awesome-opus5-5-videos](https://github.com/yihui-dev/awesome-opus5-5-videos), [Motion-graphics-skill](https://github.com/mattypark/Motion-graphics-skill) and [claude-video-effects](https://github.com/Vibha-Ramprakash/claude-video-effects).
