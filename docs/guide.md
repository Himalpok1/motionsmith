# Using Cast Rapid

## Connect an agent

Open **Set up Cast Rapid** and choose Codex, Claude Code or **Local / API**.

**Local or custom API.** Servers running on this Mac appear in the list. Choose **Connect**, or **Add connection** for a service or another address. Enter the key if it needs one, choose **Find models** and tick the ones you want. If the server can’t list its models, type a name. **Test** asks the model to use a tool and name a colour, so you know whether it can edit files and see frames. Open **Advanced** for the API type, how the key is sent and extra headers. Keys are encrypted with a key in the Mac Keychain. Changing the server address forgets the saved key. Removing a connection never moves a conversation to a different server. You choose the next model.

A local model needs to support tools, and works best with at least 32K of context. Raise the context length in your server if replies stop early.

**Codex and Claude Code.** Install and sign in to them separately. If your environment has an Anthropic API key, Cast Rapid ignores it and uses the plan you’re signed in to. To pay by key, add a connection.

Choose the agent and model before sending, including on follow-ups. In narrow conversations, the agent button opens a single menu with sections for Agent, Model and Reasoning effort. Each thread remembers its own choices. Codex choices come from its local model cache. The model menus show the newest version of each family and group previous versions under **Older models**. Claude choices and their version numbers come from the installed CLI, so they match what it will run. Enter a custom model ID in Settings → Agents → Default model → Other model if needed. Default shows the model and effort from local configuration when available and leaves selection to the CLI. Auto means the agent chooses at runtime. Replies show the model reported by the agent. Choose **Reasoning effort** beside the model or **Default reasoning** in Settings → Agents. Cast Rapid remembers a separate level for each provider and model. Codex reports levels in its model cache. For custom models and Claude aliases, the installed CLI and model determine which levels are available. If you return to agent defaults Cast Rapid may start a fresh CLI session using your conversation history to avoid retaining an earlier override. An unanswered prompt from a previous build can be submitted with the Send to button. Old messages are never submitted automatically on startup.

The app starts `codex app-server` or `claude -p` in the current video folder. The provider handles authentication and usage billing. Prompts, relevant conversation history and asset metadata go to the selected agent. Its tools can read local files and send information to the provider. Changing providers shares conversation context with the newly selected one. Only open trusted projects.

Set the default agent, model and reasoning effort for new threads in **Settings → Agents**. Changes in the composer apply only to that thread. Choose how much the agent can do without asking under **Permissions**. **Auto**, the default, lets the agent’s own review approve routine commands and handle risky ones. With a local or custom API it edits videos and asks before every command. **Full access** runs any command and changes any file on your Mac without asking. **Auto-accept edits** asks before most commands and **Ask first** also asks before writing files. When Claude asks about a command, **Allow for this thread** stops it asking about the same kind again until you quit Cast Rapid.

Open Settings with ⌘, to check local tool availability and change permissions for the next message. Settings checks for installed tools. **Set up Cast Rapid** also checks the selected agent’s sign-in using its CLI and provides Terminal commands to copy. Run the commands yourself in Terminal. Cast Rapid checks again when you return to setup. You can also choose **Check again**. A sign-in check does not measure remaining usage. In Full access, Codex runs without its sandbox and Claude Code bypasses its permission prompts. Auto uses Codex’s automatic approval review with workspace-write, and Claude Code’s auto mode. Where the CLI doesn’t offer the chosen mode, Cast Rapid falls back to accepting edits and asking about the rest. Your CLI’s own permission rules still apply. Review tool prompts in the conversation. Stop interrupts a running agent and does not undo completed file edits. Cast Rapid saves each thread’s replies and prompts together in the video folder. Provider session IDs stay in the local app profile. The desktop suite uses test subprocesses and never sends real prompts.

Context size and plan usage appear during a turn and on replies when the provider reports them. Values on saved replies are snapshots at the time of the reply. Some agents only provide token counts.

Each video’s sidebar row shows its own progress. Use the button on an active row to stop its agent or cancel its export. Agent turns on separate videos can run concurrently. Each MP4 export has its own destination and waits for the previous render. Closing the main window during a running agent, clip adjustment, or render keeps Cast Rapid active. Click its Dock icon to return. Quitting stops work.

## Make an edit

1. Drop files or folders into **Media**. The file and folder buttons also let you browse for them. ZIPs stay intact for the agent to inspect. Folders stay where they are and Cast Rapid links to them, so you can attach a whole project without duplicating it. The agent explores a linked folder and decides which files or subfolders to copy into the video. It’s told to leave your originals alone unless you ask for a change. Keep it in place while you work. To keep a snapshot instead, choose **Copy into Cast Rapid** from the menu under the folder’s name. Drop examples into **References** or paste a reference URL. Click the site name on its card to reopen the link in your browser. Files travel with the prompt even if you leave them out of the text. Click `@` for the native mention menu, or `#` for the style picker, which plays a preview of every style before you choose it. Type either symbol in the prompt to search inline. Filter by typing, move with the arrow keys, choose with Return or Tab and dismiss with Escape. Shift+Return inserts a line break.
2. Use the menu under a filename to switch its role. Use reference notes to explain which details to borrow. Deleting a mention keeps the file attached. Remove it in its section to remove all its mentions. Clear removes a group and ⌘Z restores it.
3. Send to save your video and start the agent. A question can stay in chat. With media, choose an individual original to preview. Cast Rapid shows **Current cut** once there’s an edit. Expand the activity line in chat to follow the agent’s plan and recent steps. While an agent is responding, Return defaults to **Steer** to guide the current turn. Claude Code reads it after its current step. Choose **Queue** to send after the response, or press ⌘↩ to do the opposite for one message. Cast Rapid remembers your choice. Under a queued message, **Send now** steers with it, **Edit** moves it back to the message box ahead of any draft, and the close button removes it.
4. Select a destination above the prompt or create a project there. The proposed name is selected. Type a new name or accept it with Return or by clicking away. Escape cancels. In Library, open a video's **•••** menu to move it. Search across filenames, reference notes, styles and conversations. When you switch pages, unfinished prompts appear under **Drafts** in the sidebar. Select a draft to return to its video or thread. Use its close button and confirm **Discard** to remove just the unsent prompt and attachments.

Open a project folder in Library to browse its videos and shared media. Click the archive icon on a recent video or in Library. Expand **Archived** at the bottom of the sidebar or open **Library → Archive**, then click the restore icon to bring it back. Archived starts collapsed and only appears when it contains videos or projects. Archiving hides a video from Recent and the main Library without deleting its files. Archive membership is saved per library in this app profile.

The sidebar shows up to five recent projects. Choose **Archive Project** from a project’s menu to hide the folder and its contents from Recent and the main Library. Open the folder in **Library → Archive** and choose **Restore project** to bring it back. Videos you archived individually stay archived.

Select text in a sent message or reply, then choose **Add to chat** or press ⌥Return to attach the passage to your draft as a chip, like a timed comment. Type around it to say what should change. The agent receives the whole passage. Hover the chip to read it, click it to find the original in the conversation, or use ⌘Z to undo it.

On an original with audio, **Transcribe locally** writes down what is said, on your Mac, with the time of every word. It covers English and 24 other European languages, and finds the language itself. It keeps filler words such as “um” in English, and some of them in other languages. The first use downloads the 670 MB Parakeet speech model, which then works offline. Search the transcript and choose **+** to include a line and its source time. Choose **Edit by word**, then click the first and last word. **Preview** plays the selection. **Append** creates a clip at the end of the sequence, including on an empty timeline. **Cut out** removes a uniquely matched source range on a simple, single-track cut. The original stays intact. Transcripts are cached under Transcripts in the video folder and are available to the agent on subsequent turns.

After the first message the drop areas stay hidden until you drag files into Cast Rapid or click **+** beside the agent controls. They stay visible while the draft has media or references.

## Storyboard and voiceover

Turn on **Storyboard** beside **Style** in a new video’s message box, then describe your idea. Your agent writes a script and a list of scenes instead of the video. Asking for a voiceover, a script or a video over a minute long does the same.

1. **Review** opens the storyboard. **Says** is read aloud and **Shows** is what viewers see. Edit any line, move, add or remove scenes, and set the seconds for a scene that nobody reads. Changes save as you type. To have the agent rework it, close the page and say what to change in chat.
2. Choose a **Voice**, then press play beside it or beside a scene to hear it. **Speed** and **Shape** apply to the whole video, and **Main look** to every scene without a look of its own. Pick **No voice** to show the words instead, or to keep the voice in your own footage. You can then set the seconds for every scene.
3. **Make video** records the voice and sends the approved storyboard to your agent with the time of every word, so graphics land on what is said. Lines you didn’t change are not recorded again.

Under **Style**, each scene shows how it is made. A video can use several looks: your agent chooses a main one, and others for the parts they suit. Click a scene's look to change it, or **Shot or effect** to add a ready-made scene, an effect for footage of a person, or the way a format does its job. **Use one look** puts every scene back in the main look. A short video without a storyboard is planned the same way. To keep one style, name one look in your prompt or ask for a single style. Name several to have each used where it fits.

While the video is being made, **Sneak peek** in the chat keeps you company. The narration is ready first: press **Listen** to hear it from start to end. Each scene shows its plan until it is drawn, and then a picture of it. Click a scene to look at it. The pictures are first versions, so they can still change. Heavy 3D scenes take a little longer to appear.

**Storyboard** at the top of the chat opens it again later. Change a line there and press **Make video** to update the video.

### Several agents on one video

A longer storyboard is built by two to four agents at the same time. Your agent first settles what all scenes share, such as colours, fonts and characters. Cast Rapid then divides the scenes, and each agent builds its own group. As groups are finished, Cast Rapid puts them in the video, so the preview fills in. Your agent checks the whole video at the end and gives you one reply.

- The chat shows a line for each group, such as **Scenes 1–4**, and what is happening there. After the reply, open **Built by 4 agents** to see them again.
- If a group isn’t finished, your agent has it built again or finishes it.
- Several agents can use more of your plan, or of your API credit, than one agent does. To use one, say so in chat before you press **Make video**: “build it with one agent”.
- Videos under about 40 seconds and cuts of your own footage are always made by one agent. With a model on your own Mac or network, that goes for videos under 90 seconds, because its agents share one computer and dividing a short video saves no time.

### How the voice sounds

In the storyboard you can also change:

- **How** under each line says how it is said, such as “whispering, trying not to be heard”. Your agent writes one for every spoken scene, and you can change it. ElevenLabs (Eleven v3 and v4) and Gemini follow it word for word.
- **Delivery** makes a voice calm, warm, cheerful, playful, excited, confident, serious, mysterious, sad, scared, angry or urgent. It works with ElevenLabs, Gemini and Cartesia. Deepgram’s Flux voices only get calmer or livelier, and its other voices have one tone.
- **Directions inside a line** go in brackets: `They stopped. [whispers] They’re looking at us.` They are not read aloud or shown on screen.
- Voices that run on your Mac can’t act. The storyboard tells you when a voice can’t follow its directions.
- **Pauses** sets the quiet between scenes, and **Voice volume** turns the voice down.
- **Pronunciation** is for names a voice gets wrong. Write `Kyiv` sounds like `Keev`. Words on screen keep their spelling.
- **Voice** in a scene gives it another speaker. Where a voice says a line a little differently each time, **Another take** records it again.

What you hear with a scene’s play button is the recording that goes in the video.

## Voices

Open **Audio** in the rail to try voices, get more, and choose the one new videos start with.

**On this Mac.** Five models run offline and cost nothing. They are stored in `~/Library/Application Support/Cast Rapid Voices`. Press **Remove** to delete one.

| Model           | Download | Voices                                       | You can publish it                                                                                  |
| --------------- | -------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Kokoro          | 354 MB   | 28 American and British. Needs Apple silicon | Yes (Apache 2.0)                                                                                    |
| Supertonic 3    | 129 MB   | 10, each in 31 languages                     | Yes. Say that the voice is made by AI, and don’t imitate a real person without consent (OpenRAIL-M) |
| Pocket TTS      | 101 MB   | 4 English narrators                          | Yes, if you credit Kyutai (CC BY 4.0)                                                               |
| Kitten TTS Mini | 68 MB    | 8 English                                    | Yes (Apache 2.0)                                                                                    |
| Piper           | 95 MB    | 1 British and 1 American                     | Yes (MIT)                                                                                           |

**Cloud services.** Connect ElevenLabs, Google Gemini, Cartesia or Deepgram with your own API key. A script is only sent when you choose one of these voices, and the service charges your account. Keys are encrypted with your Mac’s Keychain. Lines you have heard or recorded are kept, so they are not charged again until you change them.

**This Mac’s own voices** speak many languages. The standard ones sound a little robotic. macOS has free, more natural ones: press **Open System Settings** on the Audio page, open the voice list and download one marked Enhanced or Premium.

> [!IMPORTANT]
> Apple licenses the Mac’s voices for personal, non-commercial use only, and not for videos you share publicly. Use them for drafts and private videos.

**Your own server.** Add an OpenAI compatible connection that has a speech model, and tick that model. Its voices appear in the menu under the connection’s name. Your script is sent to that server.

**Word times.** Graphics land on words, so Cast Rapid needs to know when each one is said. Kokoro, ElevenLabs and Cartesia report it, and so do the Mac’s voices in most cases. For the others, Parakeet listens to the recording. It is the 670 MB model that also transcribes footage, and the Audio page offers it if you don’t have it. Without it, the times are estimated.

## Dashboard

Open **Dashboard** under **Audio** in the rail.

**Usage** counts the tokens your agents use, for today and the last 7, 30 and 90 days. See them by day, by model, by task and by video. Costs are what the same work would be at API prices, including the lower price for text a model reads again. With a Claude or ChatGPT plan you don’t pay them on top. Models on your Mac cost nothing, and other servers show **No price known** when Cast Rapid has no price for them. Prices are part of the app and carry the date they were checked. Voices from cloud services are not counted.

The first time, Cast Rapid adds earlier work in this library from the logs that Claude Code and Codex keep on your Mac. Only the numbers are saved, and nothing is sent.

**Storage** lists each folder with its size and a label:

| Label                   | Meaning                                                         |
| ----------------------- | --------------------------------------------------------------- |
| Safe to clear           | Temporary files. Cast Rapid makes them again when it needs them |
| Can be downloaded again | Voice and speech models                                         |
| Yours to decide         | Your videos, styles and media                                   |
| Keep                    | Settings, connections and the app                               |

Copies on a Mac can share space, so a folder can look bigger in Finder than it is. The page counts shared space once. **Clear** deletes only the safe files, after you confirm. Your videos and styles go to the Trash instead. Clearing waits until agents and exports have finished.

**Helper** runs a free check by itself each time you open it. It finds missing files, damaged folders, instructions that stop in the middle, styles that are nearly the same, and space you can free. **Check everything** sends your styles’ instructions and a summary of the library to the agent you pick, which looks for things to repair or remove. You can also ask it questions. It can only suggest: you see each change before you apply it, and changes to a style can be undone.

## Threads and batch editing

Choose **New thread** beside the video name or press ⇧⌘N. Each thread has its own history, draft and agent session. All threads for a video share its latest cut, original media and edit history. Use **New variation** when you want a separate cut. The video stays in one Library row. Once you have several conversations, each gets a tab in the header. Extra tabs scroll sideways, and the menu at the end lists every thread along with conversations from other videos that included this one. Double-click a tab to rename it or right-click for more.

Cast Rapid names new videos and threads after their first message. The selected agent’s fastest model writes the name in a separate, short request on your plan. A greeting isn’t enough to name a video, so Cast Rapid tries again on the next two messages. It never replaces a name you typed. Choose **Suggest a Name** from a tab’s right-click menu or the video’s **•••** menu to get a new one at any time.

Type `@` to search across the library. Use the category buttons or ⌥↑ and ⌥↓ to filter. Click a sent mention to visit its source, then use ⌘[ to return.

- **Threads** share earlier messages as context. Referencing a thread alone does not add its video to the edit.
- **Media** lets you attach files from other projects or videos. Cast Rapid copies them into the current video when you send.
- **Videos** make those cuts available to edit. **Projects** include shared media and the project’s unarchived videos at the time you send. Tell the agent which cuts to change.

For example, select two videos with `@` and ask “Use a subagent for each of these. Cut each to 15 seconds and keep the first spoken line.” A row for each agent shows its task and how far it is. After the reply, open **2 agents helped** to see them again. Delegation depends on the installed CLI and model and can use additional provider capacity.

The video count above the composer shows the home video and any additional videos available for follow-ups. Click it to visit a video, remove one from the next request or return to just this video. A new video or project mention replaces the previous batch. Use **Queue** to expand a batch during a running turn. While one thread is working, you can prepare another draft on the same cut. Follow **View thread** to answer questions or stop the work. Each changed cut has its own validation and recovery history.

You can also ask for work by name. The agent can search a temporary index of the library and request additional videos or propose new ones in the current project. **Include and continue** adds those videos to this thread and starts another agent turn with your original request. Check the list first. Automatic denial also declines these requests. Stopping leaves any completed edits and newly created videos in place.

<details>
<summary>See the batch controls in Cast Rapid</summary>

| Find a project with `@`                                                            | Approve additional videos                                                        | Follow two subagents                                                                            |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![Search results for the Two takes project and its two videos](agent/mentions.png) | ![Cast Rapid asks to include Citrine and create New highlight](agent/access.png) | ![Opening and End card running in parallel while Codex waits for approval](agent/subagents.png) |

These screenshots come from the desktop tests, which use sample projects and simulated agent responses.

</details>

## Organize your library

Right-click a project in the sidebar or Library, or click its three-dot button. Choose **Rename Project** and type a new name. Return saves it and Escape cancels. You can also double-click the project heading. Renaming keeps the existing folder on disk so saved links still work. **Show in Finder** opens that folder.

Use the same menus on videos, drafts and styles to change their project. Archive keeps a video in the library. Moving a video to Trash includes its conversation, edits and exports. Moving a whole project to Trash includes its shared media and archived videos. Cast Rapid keeps saved styles in the library and makes them available across projects. Both Trash actions require confirmation. Discarding an unsent draft permanently removes that draft.

## Global and project media

Open **Library → Global media** to keep music, footage and artwork available to every project in the current library. Import or drop files there, or choose **Copy to Global Media** from **Project media** or **This video**. Cast Rapid stores a separate copy in the library’s `Global Media` folder. In any draft, press ⇧⌘M and choose **Global media**, or type @ to find a file.

Choose **Project media** or press ⇧⌘M in a project. Import or drop files into the pool, search by filename, and click the duration on a thumbnail to preview it. Select clips in sequence, then choose **New video** in Library or **Add to Media** in the composer. This adds the selected clips to the current draft without sending it.

**This video** shows footage already attached to the edit. **Project media** also includes footage from other videos in that project and direct imports. Matching files with the same contents and extension appear once. Reference attachments stay out of the pool. A file already in the pool remains there if you use it as a reference in a separate prompt.

Click the menu button beside a filename and choose **Edit Details** to rename the project item or change its project. Select several files to move or remove them together. Removal hides the shared item and keeps the project copy available to existing drafts. You can undo it immediately. Moving an item adds it to the destination and removes it from the current grid. Right-click a file and choose **Move Project Copy to Trash** to reclaim space. Confirm in the footer. Original files and media already attached to saved edits are preserved.

## Review and export

- Keep the preview open while the agent works. Cast Rapid watches the composition and checks for a closed stage element with positive dimensions and duration before refreshing. These checks cannot catch every script or playback error.
- Drag the timeline to scrub. For a single moment choose **Comment here**. For a span choose **Select range** and drag, or hold Shift while dragging. Drag either end to adjust it, or use I and O. With the scrubber focused, Shift and an arrow key extend the selection in tenths of a second. Play previews the selection once. Escape clears it. **Comment on range** places the time in the prompt. Click the timestamp to replay it before sending. Add several timed notes and send them together. Click a time in chat to revisit it. **Replay section** uses the time you marked, which may move after a large change.
- Click a supported caption with its own ID, or use **Edit text** for a timed plain-text clip. Apply a correction to one occurrence or all identical captions. Right-click a selected range and choose **Remove selected time from video** to remove a range within one clip on a simple sequential track and shifts what follows. Use timed feedback for layered edits. With the player focused, ⌘Z restores the previous manual edit.
- Timed comments always seek in the current cut. Cast Rapid snapshots local derived media referenced directly in markup and CSS. Back up originals and projects separately. Dynamic script dependencies and previously overwritten files may be unavailable.
- **Export** renders an MP4 with HyperFrames. Choose a destination and keep Cast Rapid open. Cast Rapid checks dimensions, duration and expected audio tracks for supported clips. Last export offers playback and Finder access. A changed composition or replaced tracked dependency can make the export stale.

## Timeline editor

Choose **Edit timeline** next to **Export** in the viewer, press ⇧⌘E, or choose **Open Timeline Editor** from **Video actions**. The editor is available when the video is idle. It works on the same cut you review and export. Choose **New Variation** first if you want to work on a separate copy.

- **Add** places text or attached footage on a new track at the playhead. Drag the time ruler to scrub. Space plays or pauses. Left and Right step through the 30 fps preview. Hold Shift to step a second.
- Select a clip and drag it along the timeline or onto another track. Hold Option to bypass snapping, or use Option with Left and Right to nudge the clip. The arrow buttons swap neighboring clips on the same track. Moving or deleting a clip leaves the other clips in place.
- Drag either edge to trim. **Source in** changes where playback starts in the original. Use **Split** (⌘B) inside a simple clip to edit the two pieces independently. Linked or animated elements may require a change through chat.
- Choose **Transform** in the inspector to move a supported layer in the viewer. Drag inside its outline to move it or drag a corner to resize it. Hold Option to ignore alignment guides. Escape cancels a drag or exits Transform.
- Type exact values in the inspector. Return applies a field and Escape cancels typing. Changes save automatically. Undo with ⌘Z and redo with ⇧⌘Z.
- Shift-click or Command-click clips to select more. ⌘A selects all. Option and an arrow nudge the selection together. Delete removes the selected clips. Shift-Delete closes the gaps on one simple, non-overlapping track and leaves other tracks in place.
- Select a non-looping imported video or audio clip for **Playback** adjustments. Set speed from 0.5× to 2×, mute, adjust volume, or set fade durations. A waveform shows the source signal with the clip’s level and fades. Speed changes the clip length without moving later clips.
- On imported video, choose a transition color and set fade times in seconds. For a dip between shots, fade out of the first and into the second. Set start and end zoom, move the playhead inside the clip to add up to twelve intermediate zoom keyframes, and adjust brightness, contrast, or saturation. **Apply adjustments** renders a local copy with FFmpeg using the original source. This takes time and disk space. Reapplying after trimming fits the effects to the new range.
- Select timed plain text to set the font, weight, size, and hex color. Choose **Apply style** for that clip or check **All text on track** first. **Export subtitles** saves the selected text track as SRT or WebVTT.
- Drag the dividers to resize the inspector and timeline. Cast Rapid remembers both sizes. Double-click a divider to reset it. **Fit** shows the entire cut at the new duration after a trim.

HyperFrames motion graphics play in the preview and render into the MP4. The timeline shows timed elements as clips, including text and graphic layers. Ask for changes to custom animation paths and easing in chat.

- **Done** returns to the conversation with the draft intact. On the next request, Cast Rapid gives the agent a short summary of manual changes, including review trims and caption fixes. It asks the agent to read the current cut and preserve those changes unless you ask otherwise.

## Repeat a format

Open the actions menu on a video to choose one of two starting points.

- **Next episode** starts a fresh draft with the project's destination, previous styles and an editable target format and length when available. Choose reusable shots from Project media.
- **New variation** creates an independent copy of the composition, its sources and supported dependencies. The copy starts a separate conversation. Give it a distinct name before exporting each alternative.

## References and styles

Click **References** and paste a link to attach it immediately, or type a link and press Return. Pasting a URL in chat keeps it as editable text. Choose **Use link as reference** to attach it too. Drop local examples here or click the file icon to browse. Write what to borrow directly under each reference. Clicking an optional reference mention also focuses that note. Return goes back to the prompt and Shift+Return adds a line. Click a local or downloaded reference thumbnail to preview it beside your notes. **Add timestamp** pauses a video or audio reference and inserts the current time into its note. Use ⌘Return to finish.

For footage, click the link icon beside **Media** and paste a public video URL, or drop the link onto **Media**. Cast Rapid downloads it automatically. Escape or the close button returns to the file drop area. Reference links stay online until you choose **Download**. Click any sent attachment or its `@` mention to see the file, notes and original URL, including after a download. Use only media you have permission to download. Availability and format depend on the site. Files are cached in the library’s Downloads folder. Downloading the same URL again reuses the local copy.

**Settings → Storage** shows the size of tracked downloads and the amount eligible for cleanup. Use **Keep offline** to protect individual files or **Clear unused downloads** to move eligible files to Trash. By default Cast Rapid checks on startup and daily while open, and moves unused downloads to Trash after 30 days. Choose 7, 30 or 90 days or Never. Empty Trash to reclaim space. Shared disk blocks can make the space recovered smaller than the file sizes shown.

Cast Rapid skips active drafts and leaves originals, project assets, saved styles and unrecognized files alone. Download history and links are stored locally per library. Under **Previous downloads**, use **Download again** if the source is still available or **Forget** to remove the history entry. Keep an offline copy of anything you can’t afford to lose.

**Styles** opens on an overview: one look playing, then a row of formats, motion looks, shots, effects and your own styles. Each kind has a page with groups to filter by. Hover over any picture to see it move. Click it for a large preview, what it is good for and, for looks, an example you can try. The same pictures appear wherever a style is chosen: the `#` picker, the row under the prompt on the New video page and the main look and scenes of a storyboard. In the picker, move with the arrow keys and press Return to use the selected style.

**Formats** has ten recipes for a whole video. Choose one under the prompt on the New video page, from Styles, or by typing `#` and its name. It starts your message, and you finish the sentence:

- **Product promo** turns a website into a 20 to 30 second ad. Give the address. The agent opens the page once and saves its screenshots, logo, pictures, colours and words in the video’s `edit/site` folder, then lists the claims it used so you can check them. Pages behind a sign-in can’t be captured, so attach screenshots instead. Use only sites and pictures you have the right to use.
- **Explainer** teaches one idea in about a minute. It turns on **Storyboard**, so you approve the script and pick a voice first.
- **Hype reel** announces a launch or an event in under 20 seconds of fast words. Give the date and the place.
- **B-roll for a talking video** keeps your voice and covers it with graphics and pictures on the right word. Attach the video.
- **Podcast clip** finds the best minute of a recording and adds a hook and captions. Attach the recording.
- **Photo story** turns 5 to 20 photos into a slow film with captions.
- **Cut to the beat** cuts your clips and photos to your song. Attach both. Loud parts get faster cuts, and the best picture lands where the song opens up. It works on songs with a steady beat of four, and never downloads music.
- **Data story** turns your numbers into a short film that makes one point. It only uses the numbers you give.
- **Screen demo** shows how to do something in an app and zooms in on every click. Attach a screen recording or screenshots.
- **Top list** counts down to number one with a picture and a reason for each.

Choose another format to swap it, or the same one again to take it out. A format works together with a look, shots and effects.

**Motion looks** has 40 built-in looks in six groups: Graphic, Hand-made, Drawn, Screen, 3D and Cinema. Choose **Use** on one or type `#` and its name in a prompt. **Make my own version** saves a copy you can change.

Not sure what to make? Choose **Try an example** under the prompt on the New video page. It fills in a look and a prompt that suits it. Press it again for another one, or change the words to your own.

**Shots** has 42 ready-made scenes for motion graphics: titles, words, numbers and charts, ideas such as steps and comparisons, phone, browser and chat screens, three transitions and an end card. Choose one or type `#` and its name, then say what it should show, for example “#BarRise with our sales per month, then #EndCard”. Shots in one video share colours and a font, and work in wide and vertical videos. Each one is a clip in the timeline, so you can move it, trim it or ask for other words. A big number can have a line above it and start its count where you say, for example “#BigCount from 40 to 4,250 books”. PhoneTilt, BrowserScroll, PictureWall, TextWindow, CompareSlider and CardRing show your own pictures when you attach them.

**Effects** has 16 ready-made effects for footage of a person or a product, such as a word behind you, cards that circle you, a checklist or a punch-in. Choose **Use** or type `#` and its name, then say when it happens and what it says, for example “#BehindWord on _focus_ at 0:12”. The agent finds you in the shot with the person detection built into macOS, so nothing is downloaded or uploaded, and keeps graphics off your face. Change the words or move the effect in the timeline afterwards. A cutout covers the footage that was under the effect when it was added. If you move the effect to another part of the video, ask the agent to add it again there.

**My styles** starts empty. Open **Styles** in the rail at the left to bundle instructions, files or both. A single style can cover any mix of decisions, and you can combine several styles in a prompt. You can also save a reference note or any agent reply as a style. Display names keep their punctuation. Cast Rapid collapses repeated spaces and creates a separate hyphenated handle for use in chat. Styles are available across projects by default. The project checkbox limits where a style appears in the # picker. It does not limit which styles the agent can consult. Choose **Save look** on a supported caption to capture its typography and a sample. Select it with `#` in a prompt to share its instructions and asset context with the agent. The library stores each style in its own folder under Styles with style.md, style.json and Assets.

### Create a style in a chat

Open **Styles** and choose **New style**. Describe the look, the mood and how things should move, as you would to a person. Under the message are two link fields, one for a GitHub repository and one for a YouTube video or any other page. **Add files** and **Add folder** take pictures, videos, notes and more.

Cast Rapid looks at the references on your Mac: it reads a repository’s design files, takes stills from a video, and measures the colours and fonts of a web page. Your agent gets those with your words, on your plan. The first version of the style appears beside the chat. Ask for changes (“slower”, “use a dark background”), or edit the name, description, colours and instructions yourself. If there is no picture to show, your agent draws a preview.

If the draft is close to a style you already have, the chat says so. **Update the old one** folds the new ideas into that style and shows you which lines are new or removed. Its name, preview, files and project stay. **Save as new** keeps them apart, and you can still switch back to a new style until you save. You can also ask: “improve my Ink Toon style with this”. Videos you already made keep their own copy of the style. Styles that come with the app aren’t changed.

Nothing is added to your library until you choose **Save style** or **Save and use**. You can leave and come back, the conversation stays. **Start over** clears it. To write everything yourself, choose **Fill in the details yourself instead**.

### Share a style

**Styles → Shared** has styles that other people made. Search, open one to read its full instructions, then choose **Add to My styles**. You get your own copy, which you can change. None of this needs a sign-in.

To share one of yours, open the menu on its card in **My styles** and choose **Share Publicly…**, or choose **Share a style** under **Shared**. The first time, sign in with GitHub: the app shows a short code to type on GitHub’s page. Cast Rapid learns your GitHub name and account number, and never gets your password, email address or repositories.

The page shows exactly what others will see: the name, description, instructions, links, pictures and a silent preview of up to six seconds. Change or leave out anything you like. Your own copy stays as it is. Fonts, sounds, full videos and other files are not sent. Share only what you made or may share.

Every style is reviewed before anyone else can see it. **Shared by you** shows whether it is waiting, public or declined, with the reason. Sharing a style again sends an update, and the public version stays until the update is approved. **Stop sharing** removes it from castrapid.com. Copies that people already added stay with them. The menu beside your name signs you out or deletes your account with everything you shared.

### Suggestions

Style suggestions appear below the latest reply, starting with the first cut. If the agent leaves the list empty, Cast Rapid can offer a draft from your reference notes and links without another agent request. This works when you reopen an older edit, too. Open **Suggestions** above the conversation to review suggestions without losing your place. The agent can refine them as you give feedback. Review a suggestion to edit the instructions, links, example files and preview before saving it. An update shows the current instructions for comparison. Closing an inline suggestion hides it for this visit. Reopen **Suggestions** to see it again or dismiss it there to skip that proposal. **Review conversation** asks Codex or Claude Code to read the saved history in a separate request on your plan. It starts with the thread’s agent. Use the menu beside it to pick the other one.

The agent can consult the entire style library from any thread, including styles scoped to other projects. Project scope controls the `#` picker. You can ask the agent to create, revise, rename, move or remove styles. Review proposed changes in the conversation. Existing edits keep their copies of applied styles.

Hover over or focus a style card in My styles to play its first local video reference muted. Reduce Motion disables autoplay. Links and still images alone have no motion preview. The Styles grid shows the complete frame, including titles and subtitles at the edges. Click a cover in the editor to enlarge it. Under **References**, click an image or video to inspect it without changing the cover. Press Escape or choose **Done** to return to the editor. Under **Preview**, choose an icon, a reference image or a frame from the cut when available. A linked video can contribute a still while keeping its URL for future motion and pacing analysis. Screenshots and contact sheets can travel with the style. **Generate with** saves the style immediately and uses your agent plan to create a still illustration. The result appears in Styles and the `#` picker and stays separate from the reference files sent to future edits.

Cast Rapid asks agents to keep disposable analysis downloads in a temporary folder for each turn. Cast Rapid removes that folder after the turn and checks for abandoned folders when the library reopens. This cleanup leaves your originals, explicit downloads and saved style files alone.

## Assets

An asset is a picture you use again: a character, an object, a background or an icon. Each one belongs to one style, so it fits every video in that style. It can have several poses or versions.

Open **Assets** in the rail at the left and choose **New asset**. Pick a motion look or one of your own styles, give the asset a name, then make it in one of two ways:

- **Describe it.** The agent chosen in your message box draws it in the background, on your plan or with your model. Name poses such as “standing, waving” to get more than one. You can leave the page while it draws.
- **Use my pictures.** Add up to 12 SVG, PNG, JPEG or WebP files. The first one is the main picture. Pictures that contain scripts, animation or links to other files are refused.

To use an asset, press the cube button in the message box or type `@` and its name. If you haven’t chosen a style, the video takes the style of the asset. Agents also see your assets without a mention, and use one that fits instead of drawing it again.

Agents save assets themselves. When a video leaves them with a character, prop or background that other videos in the style can use, they keep up to four, and the reply shows **Saved to Assets**. You can also ask: “save the robot as an asset”. An agent never replaces an asset you made or edited.

Open an asset to see its versions and the notes your agent gets. **Change it** has it drawn again from your request, and **Go back a version** undoes that. **Delete** moves it to the Trash. Videos keep their own copies, so changing or deleting an asset doesn’t affect them. The library stores each asset in its own folder under Style Assets.

## Shortcuts

The rail at the left opens a new video, Library, Styles, Assets and Settings. The sidebar beside it shows live activity and requests for approval. Completed rows show the project or agent, available duration and time since the last message.

Press ⌘K to search commands, videos, drafts and projects. Use the arrow keys and Return to choose a result, or Escape to cancel. ⇧⌘K goes straight to Library search.

Press ⌃Tab to return to the last workspace page. Hold Control and press Tab repeatedly to move through recent pages, or add Shift to reverse direction. Release Control to switch or press Escape to stay.

Cast Rapid follows the Mac appearance by default. Choose **System**, **Light** or **Dark** in **Settings → General → Appearance**.

In **Settings → Shortcuts**, select a shortcut and press new keys to change it. Escape cancels recording. Reset one shortcut or restore all defaults.

Use ⌘N for a new video and ⌘[ or ⌘] to navigate. **New video** and ⌘N inherit the destination when you’re inside a project folder. Elsewhere they start with **No project**. Use ⌘S to toggle the sidebar, ⌘P to toggle the preview and ⌘, to bring Settings forward. Drag the divider to resize the preview or double-click it to reset.

Space plays or pauses the visible cut or original, even after a click on a sidebar or preview button. Text fields keep Space for typing. On the cut, Left and Right skip one second, Shift+Left and Shift+Right skip five seconds, and C attaches the playhead or selected range to your prompt.

## Use it from an iPhone

The companion app works on the same library as Cast Rapid on your Mac. From the phone you can:

- Send prompts with footage, styles and assets, and answer the agent’s questions and permission requests.
- Edit and approve a storyboard, and edit clips, text and subtitles on the timeline.
- Watch, export, share or save a video.
- Rename, move, archive and delete videos, and manage projects, media, styles, assets and voices.

Before you start, put the iPhone and the Mac on the same Wi-Fi network, or set up [Tailscale](https://tailscale.com) on both with the same account. With Tailscale the phone also works away from home.

1. Turn on **Settings → iPhone → Allow my iPhone to use this Mac**. macOS may ask whether Cast Rapid can accept incoming connections. The phone needs that.
2. Open the companion app and scan the code. A code works once, for ten minutes. **Copy link instead** gives you the same code as a link.

No iPhone section in Settings? Then this copy of Cast Rapid is older than the phone app. Update both. When the two don't fit together, the phone says which one to update.

What you write on the phone is kept when the app closes or the connection drops, and a message that is sent again after a lost answer arrives only once. If a scene changed on both devices, the phone shows both versions and you choose.

Cast Rapid must be open and the Mac awake. Cast Rapid keeps the Mac awake while an agent works, but not between jobs. Away from the Mac’s Wi-Fi, Tailscale must be connected on both devices.

You can change the agent, model and effort from the phone. Some things stay on the Mac: how much the agent may do without asking, API keys, and choosing the library folder. The phone can answer permission requests, so only connect a phone you trust. The connection is encrypted, and the phone accepts only this Mac’s certificate. To remove a phone, press **Disconnect** beside it in Settings.

## Local storage

The default library is `~/Movies/Motionsmith`, named before the app became Cast Rapid. Settings → Library → Switch folder opens a separate library in the chosen folder. It leaves the previous library in place. Open only folders you trust. Avoid editing the same library in two app instances.

Opening Cast Rapid again brings the running copy forward. To switch builds, let active work finish and quit with ⌘Q first. If an older copy is holding your drafts open, quit that copy and choose **Restart Cast Rapid** in the new one. You can keep the same library.

Projects contain a project.json file, a media.json index for direct imports and retained footage, and shared Assets and References folders as needed. Each video under Videos has a video.json, the original conversation.jsonl, a HyperFrames index.html and local assets. Additional conversations are stored as JSON Lines files under Threads in that same folder. Files use content-based filenames to avoid collisions. Attached folders are linked by their location. Folders you copy into Cast Rapid get a separate snapshot, including nested files and empty directories but not symbolic links or special files. Original names are stored in the conversation. On the same APFS volume, Cast Rapid uses native copy-on-write clones so independent files can share disk space until changed. When cloning is unavailable, including across drives, Cast Rapid falls back to a full copy. New messages in the same video reuse existing assets. Moving a video leaves shared media in its previous project. Keep original footage and backups.

Cast Rapid preserves external edits to index.html. Importing clips leaves the cut intact. Restart the app to pick up other external file changes.

Unsent prompts and attachments are autosaved in local IndexedDB per library, video and thread. Drafts are specific to the app profile and origin. The first launch on each origin imports saved prototype videos without deleting the old IndexedDB data. Development and production can share disk projects but have separate drafts and migration markers.
