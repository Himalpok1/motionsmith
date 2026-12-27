// Holds a phone's request until something changes. The socket stays open for
// the next request, so nothing may be left on it when this one is answered.
function pause(socket, waiting, longest, gather = 250) {
  return new Promise((resolve) => {
    let soon
    const finish = () => {
      clearTimeout(limit)
      clearTimeout(soon)
      waiting.delete(wake)
      socket.off("close", finish)
      resolve()
    }
    // Replies arrive a few letters at a time. Gather them up.
    const wake = () => (soon ??= setTimeout(finish, gather))
    const limit = setTimeout(finish, longest)
    waiting.add(wake)
    socket.once("close", finish)
    if (socket.destroyed) finish()
  })
}
module.exports = { pause }
