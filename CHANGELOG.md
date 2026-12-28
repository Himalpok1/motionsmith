# Changelog

## Unreleased

- **A sneak peek while your video is being made.** After you press **Make video**, the chat shows the scenes and plays the finished narration, with each word lit up as it is said. Every scene gets a real picture as soon as it is drawn, long before the video is done.
- **Smaller prompts.** A chosen style is sent to the agent once instead of twice, and saved assets of other styles are listed in short. Claude Code loads only the tools a video needs, which leaves out about 14,000 tokens on each step. After very long planning, **Make video** starts the build in a fresh session, from the storyboard, the voiceover and notes the agent leaves for it. Skills and connected apps from Claude Code are no longer available inside Cast Rapid.
- **A Dashboard.** It sits under **Audio** in the rail and has three parts:
  - **Usage** shows the tokens used today and in the last 7, 30 and 90 days, by model, task and video, and what they would cost at API prices. Models on your Mac are free. Earlier work with Claude Code and Codex is included where their logs still exist.
  - **Storage** shows every folder Cast Rapid made, how much space it really takes and whether it is safe to delete. One button clears the temporary files.
  - **Helper** checks your videos, styles, formats, looks, effects and folders. The basic check is free. **Check everything** asks the agent you choose to look deeper and suggest fixes. Nothing changes until you press the button.
- **Longer videos are built by several agents at once.** After you press **Make video**, your agent settles the colours, fonts and characters, and two to four agents then build a few scenes each at the same time. Finished scenes appear in the preview one group after another. The chat shows who is working on which scenes, and you still get one reply. Several agents can use more of your plan than one. For a single agent, say so in chat, such as “build it with one agent”. Short videos and cuts of your own footage are made by one agent, as before. For a model on your own computer, short means under 90 seconds.
- **Claude Code’s helpers finish their work.** When Claude Code let agents work in the background, the turn could end before they were done. Now Cast Rapid waits for them.
- **Voices that act.** Your agent now directs the performance while it writes the script: who is speaking, and how each line is said. ElevenLabs and Gemini follow those directions in plain words, and Cartesia gets the closest emotion. Change them under **How** in the storyboard, or write `[whispers]` inside a line. There are four new deliveries: playful, scared, angry and urgent.
- **Whispers stay quiet.** Every line used to be evened out to one loudness, which flattened the performance. Now each line keeps its own soft and loud parts.
- **You can see which voice you have.** Voices show where they come from, such as Bella from ElevenLabs or Bella from Kitten TTS. The storyboard and the Audio page say when a voice can’t act, and an agent no longer swaps your cloud voice for another one.
- **Deepgram’s Flux voices.** They can be calmer or livelier.
- **Create a style by talking about it.** **New style** is now a chat. Describe what you have in mind, add a GitHub link, a YouTube video or any other page, files or a folder, and your agent writes the style beside the conversation. Ask for changes or edit it yourself, then save. The form is still there if you prefer it.
- **Update a style instead of making a twin.** When a new style is close to one you have, the chat offers to update that one. You see what changes before you save.
- **Share your styles.** Sign in with GitHub and choose **Share Publicly…** in the menu of one of your styles. You see exactly what others will get before you send it, and it appears after a review. Find styles from other people under **Styles → Shared** and add them to your own. Looking around needs no sign-in.
- **A new name.** Motionsmith is now Cast Rapid. Your videos, settings, API keys, voices and paired iPhone stay where they are.
- **Exports always match the video.** A changed picture, clip, font or script inside a cut now makes a new MP4. Before, an old one could be used again. History, copies and undo keep those files together too.
- **Nothing is sent twice.** The iPhone and the Mac recognise a message that was already received, also after a lost connection.
- **Drafts are safe.** Unsent messages and storyboard changes on the iPhone stay after closing the app. When a storyboard changed on both devices, you choose which version of a scene to keep.
- **Storyboard or straight to a cut.** Both apps suggest **Draft storyboard** or **Make cut** from what you wrote, and you can always pick the other.
- **Favourites and recent styles** come first in the style picker.
- **Damaged chats can be recovered.** The readable messages come back and the original file is kept beside them.
- **A brighter look.** Every section has its own colours behind it, with rounded cards and a floating rail on top. A small mascot keeps you company while a video is being made, and the picture’s edge fills up as it exports. Settings matches. It works in light and dark, and stays still with **Reduce motion** on.
- **Use Cast Rapid from your iPhone.** Turn on **Settings → iPhone** and scan the code with the companion app. Make and change videos, edit storyboards and the timeline, and manage projects, media, styles, assets and voices from the phone, while the work happens on your Mac. It is off until you turn it on.
- **A new Audio section.** Try any voice with your own words and choose the one new videos start with. Five free models can be downloaded and run on your Mac: Kokoro, Supertonic (31 languages), Pocket TTS, Kitten TTS and Piper. Or connect ElevenLabs, Google Gemini, Cartesia or Deepgram with your own API key.
- **More control over the voice.** The storyboard now sets the delivery, the pauses between scenes, the voice's volume and how names are pronounced. A scene can have its own speaker, delivery or another take. What you hear there is the recording that goes in the video.
- **Word times for downloaded and cloud voices.** When a voice doesn't say when it speaks each word, the speech model that transcribes footage listens to the recording. Before, the times were estimated.
- **Tables in replies look like tables.** They used to show as lines of text with `|` marks. A wide one scrolls sideways.
- **“Watch cut” no longer covers “Saved to Assets”** under a reply.
- **Quicker checks by agents.** One `review` step checks a video and takes its pictures together, in about half the time. A check that couldn't run no longer reads as “No errors”.
- **No unasked MP4s.** Agents leave exporting to the Export button unless you ask for a file.
- **Exporting an unchanged video is instant.** The last file is used again, unless anything in the video changed.
- **Smoother long chats.** Earlier replies no longer redraw while a new one is being written.
- **Clearer names.** The button above a chat is now **Suggestions**, examples are always **Try an example**, and the number for footage is **Number card**.
- **Assets.** A new section beside Library and Styles keeps characters, objects, backgrounds and icons, each made for one style. Describe one and your agent draws it, or add your own pictures. Put it in a video with the new button in the message box or by typing `@`. Agents check your assets before they draw something new, and save what they made well and can use again.
- **Looks move the way they should.** A blueprint now draws itself and Bauhaus shapes turn on their grid. Before, agents often took only a look's colours. Every look has short rules for its movement and working code, which agents get with one command before they build. Shots can take a look's colours and font too.
- **A better big number.** The shot has a line above the number, larger words below in the video's own font, and a count that can start from any number, such as 40 to 4,250.
- **Several styles in one video.** Agents now plan a video part by part and give each part the look, shots and effects that suit it, such as a blueprint for how a thing works and a chart for its numbers. One main look, an accent colour and a headline font hold it together. The storyboard shows the style of every scene as a picture, and you can change any of them or go back to one look.
- **Shots keep their lines.** The timeline shows every line of a shot's words. Before, clicking into the Text field and out again joined them, which broke the shot.
- **See a style before you choose it.** The # button opens a picker with a picture of every style, and plays the one you're on. The New video page, the typed # list and the storyboard's look show the same previews.
- **A new Styles section.** It opens on an overview, sorts each kind into groups and gives every built-in style a page with a large video, what it's good for and an example.
- **More styles.** There are now 40 motion looks, 42 shots and 10 formats. New formats are Hype reel, Podcast clip, Photo story, Data story, Screen demo and Top list.
- **Storyboards keep their length.** Without a recorded voice, a scene with words now lasts as long as the storyboard says. Before, the app threw that length away and timed the scene by its word count, so a three-minute edit of your own footage could come out at one minute. You can set the seconds for every scene of these videos.
- **Faster exports.** Exports draw several parts of the video at once. On an M5 Max they took a third to two thirds of the time.
- **Cleaning up a long recording starts right away.** Agents used to stop at a storyboard when a recording was longer than a minute. Now they make the edit.
- **More of the ums go.** The transcript for agents also lists sounds that have no word, which are often an “uh” the speech model left out and showed as a pause.
- **Readable websites in promos.** The empty sides of a wide page are left out, so its words are larger in the video.
- **Explainers feel less like slides.** No scene counters, progress bars or a heading on every scene, and labels sit next to what they name.
- **Word times for every Mac voice.** When a voice doesn’t say when it speaks each word, the times are estimated instead of missing.
- **Fewer failed checks in Codex.** It opens the preview browser outside its sandbox from the start instead of failing first.
- **Transcripts you can cut on.** Transcribe locally now keeps filler words such as “um”, finds pauses and lines said twice, and places each word where its sound starts and stops. Before, filler words were left out and most pauses were hidden, so agents could not remove them. It covers 25 European languages instead of English only. The speech model is a new 670 MB download.
- **Settings to match.** The Settings window has the same dark rail, type and flat cards as the rest of the app. Pick light or dark from small pictures of each.
- **A look of its own.** Motionsmith no longer shares Chop's design. A dark rail holds New video, Library, Styles and Settings, the video sits on a stage at the left and the chat is docked at the right. New colours, type, icons, welcome art and installer art follow the keyframe curve in the app icon, in light and dark.
- **Nine more looks.** Isometric, Chalkboard, Comic pop, Fine serif, Pixel quest, Film title, Liquid chrome, Stitch and Trail map make 20 in all. Each has a moving preview and an example that agents can read.
- **Example prompts.** Try an example on the New video page fills in a look and a prompt that shows what it can do. Press it again for another. Every look has one.
- **Better vertical videos.** Agents keep words clear of the buttons and captions that TikTok, Reels and Shorts put over a video.
- **Easier to read.** Riso print, Glass product and Soft clay have stronger colours behind and in their text.
- **Video formats.** Four recipes for a whole video, on the New video page, in Styles or with `#`: a product promo from a website, a narrated explainer, B-roll for a talking video, and clips cut to a song. Agents can save a page’s real screenshots, logo, colours and words, and find the beats and loud parts of a song so that every cut lands on one.
- **Shot library.** Build a video from 30 ready-made scenes in Styles or with `#`: titles, charts, steps, timelines, phone and browser screens, chats, transitions and an end card. Shots share one set of colours and a font, follow each other on the timeline, and work in wide and vertical videos.
- **One installed copy.** `bun run install:mac` builds the app and replaces the copy in Applications.
- **Storyboard and voiceover.** Turn on Storyboard and your agent writes a script and scenes first. Edit any line, reorder scenes, pick a voice and hear it, then press Make video. The app records the voice on your Mac and gives the agent the exact time of every word, so graphics land on what is said. Works with every agent, and with speech models from your own API connections.
- **Voices you can publish.** Get Kokoro’s 28 American and British voices from the storyboard, a free 354 MB download that then works offline. Apple allows the Mac’s own voices for personal videos only.
- **Effects for footage.** Pick one of 16 in Styles or with `#`: a word behind you, a spotlight, orbiting cards, punch-ins, checklists, stamps and more. They find the person on your Mac, follow their head and stay off their face, in wide and vertical videos.
- **Styles page.** With no saved styles, it opens on Motion looks instead of an empty page.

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
