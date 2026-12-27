# Changelog

## Unreleased

- **Effects for footage.** Pick one of 16 in Styles or with `#`: a word behind you, a spotlight, orbiting cards, punch-ins, checklists, stamps and more. They find the person on your Mac, follow their head and stay off their face, in wide and vertical videos.

## 0.1.0

The first version of Motionsmith, based on [Chop](https://github.com/ReedG20/chop) 0.1.2.

- **Use your own model.** Connect a server on your Mac or any OpenAI or Anthropic compatible API, and test whether a model can edit files and see images.
- **Or use your plan.** Run the Claude Code or Codex CLI you already have.
- **Start from a prompt.** A studio kit gives agents a guide to motion design, 11 looks, sound effects, fonts, and animation and 3D libraries.
- **Start from footage.** Cut, caption and add graphics, then adjust the result in the timeline.
- **Matching previews.** Bundled fonts look the same in the preview and the export. Seeks are no longer lost while a heavy scene loads.
- **Safer defaults.** Agents ask before risky commands. API keys are encrypted and stay on your Mac, apart from requests to the server you chose.

### Known limits

- Apple silicon Macs with macOS 14 or later. There is no signed download yet, so build it from source.
- Full videos have been made with a local Qwen model and with Codex on a ChatGPT plan. The Claude Code connection passes automated tests with simulated replies, but has not been tried with a live account in this version.
- Footage editing has been tried with a local model on a short clip without speech. Cutting by what people say has only been tested with simulated replies.
- Results depend on the model. Small models may need a second try.
