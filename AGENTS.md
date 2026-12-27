# Cast Rapid development

Keep automated checks offscreen by default. Use `bun run test:desktop` from the repository root for the isolated, hidden Electron window. Set `CHOP_SHOTS` to an existing absolute directory to capture screenshots. Avoid opening or reloading the user's window for testing unless the behavior genuinely requires a visible window.

Exercise the affected workflow end to end, including keyboard input, empty states, navigation and restoration. Inspect UI changes in both appearances and at the minimum window size. Keep regression coverage in the desktop tests.

Use HugeIcons for interface icons, including disclosure chevrons, add, playback and close controls. Avoid text characters or default disclosure triangles as stand-ins for icons. Keep keyboard shortcut notation as text.

Prefer inline actions and workspace pages for multi-step tasks. Keep drafts intact. Use native Mac menus or anchored AppKit controls for brief contextual changes. Settings belongs in its own nonmodal window. Keep test windows and native popovers offscreen.

Only one copy of Cast Rapid belongs on the Mac: `/Applications/Cast Rapid.app`, always the newest build. After app changes, run `bun run install:mac`. It builds, replaces that copy and leaves none in `release`. Include an **Open Cast Rapid** link to it in each handoff.

Internal names still say `chop` (`window.chop`, the `chop:` protocol, `CHOP_*` variables). Keep them, so changes from the original project stay easy to merge. The settings folder, `Movies/Motionsmith`, the voices folder, the Keychain entry, the bundle IDs and the `motionsmith:` pairing link keep the app's first name. Renaming any of them would hide someone's library, keys or pairing. Everything a person can see says Cast Rapid.

`apps/desktop/kit` is read by agents and copied into videos. After changing a look, a shot or an effect, run `node kit-previews.mjs Name` in `apps/desktop`. A look's `moves.md` is what `looks show NAME` prints: short rules, then code. After changing one, run `node kit-moves.mjs Name --to FOLDER` and look at the frames. After adding or describing any style, run `node kit-styles.mjs`, which writes the list agents choose from. After updating HyperFrames, run `node kit-fonts.mjs`. Only add work with a licence that allows it, and list it in `NOTICE.md`.
