// What the agent is told about the files in a thread. A long thread repeats
// the same details every turn, so only what matters now is written out. The
// rest is one short line each, with everything in a list the agent can open.
const nearby = 8

function describe(message, last) {
  return message.assets
    .filter((a) => !a.scope)
    .map((a) => ({
      current: message === last,
      name: a.name,
      kind: a.quote
        ? "quote"
        : a.range
          ? "feedback"
          : a.style
            ? "style"
            : a.reference
              ? "reference"
              : a.mime === "inode/directory"
                ? "folder"
                : a.media && !/^(audio|video|image)\//.test(a.mime)
                  ? "file"
                  : "footage",
      mime: a.mime,
      file: a.linked ?? (a.media ? "assets/" + a.media : undefined),
      linked: a.linked ? true : undefined,
      url: a.url,
      seconds: a.duration,
      hasAudio: a.hasAudio,
      width: a.width,
      height: a.height,
      note: a.reference || a.range ? a.note : undefined,
      range: a.range,
      text: a.quote?.text,
      from: a.quote?.role,
      styleId: a.styleId,
      styleLinks: a.styleLinks,
      styleInstructions: a.instructions,
      styleFiles: a.styleFiles,
    }))
}

function attachments(messages) {
  const last = messages.at(-1)
  const all = messages.flatMap((m) => describe(m, last))
  // The same file or style sent again is one thing, described where it was
  // sent last.
  const same = (a) =>
    a.file ??
    (a.kind === "style" ? "style:" + (a.styleId ?? a.name) : undefined)
  const latest = new Map(all.map((a) => [same(a), a]))
  const once = all.filter((a) => !same(a) || latest.get(same(a)) === a)
  const said = last.text.toLowerCase()
  const older = once.filter((a) => !a.current)
  const recent = new Set(older.slice(-nearby))
  // The style in use keeps its direction, however long ago it was chosen.
  const style = older.findLast((a) => a.kind === "style")
  const matters = (a) =>
    a.current ||
    recent.has(a) ||
    a === style ||
    // Leave to read these goes with the thread, and so do their rules.
    a.linked ||
    (a.name && said.includes(a.name.toLowerCase()))
  const files = once.filter(matters)
  const rest = once
    .filter((a) => !matters(a))
    .map(({ name, kind, file, seconds }) => ({ name, kind, file, seconds }))
  return { all, files, rest }
}
module.exports = { attachments }
