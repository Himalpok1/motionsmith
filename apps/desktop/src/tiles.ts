// The nearest tile above, below or beside the current one, wherever the
// headings put it.
export function neighbour(tiles: HTMLElement[], from: number, key: string) {
  if (key === "ArrowRight") return Math.min(from + 1, tiles.length - 1)
  if (key === "ArrowLeft") return Math.max(from - 1, 0)
  const down = key === "ArrowDown"
  const here = tiles[from].getBoundingClientRect()
  let best = from
  let least = Infinity
  tiles.forEach((tile, i) => {
    const rect = tile.getBoundingClientRect()
    const rows = down ? rect.top - here.bottom : here.top - rect.bottom
    if (rows < -1) return
    const distance = rows * 4 + Math.abs(rect.left - here.left)
    if (distance < least) {
      least = distance
      best = i
    }
  })
  return best
}
