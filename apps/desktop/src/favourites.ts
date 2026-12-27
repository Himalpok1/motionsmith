import { useState } from "react"

const read = (key: string): string[] =>
  JSON.parse(localStorage.getItem(key) || "[]")
const write = (key: string, list: string[]) =>
  localStorage.setItem(key, JSON.stringify(list))

// The styles someone uses, newest first, and the ones they marked.
export function usedStyle(style: string) {
  write(
    "styleRecents",
    [style, ...read("styleRecents").filter((s) => s !== style)].slice(0, 24)
  )
}
export function useFavourites() {
  const [favourites, set] = useState(() => read("styleFavourites"))
  // What was used last stays in place while the list is open.
  const [recents] = useState(() => read("styleRecents"))
  return {
    favourites,
    recents,
    toggle(style: string) {
      const next = favourites.includes(style)
        ? favourites.filter((s) => s !== style)
        : [style, ...favourites]
      write("styleFavourites", next)
      set(next)
    },
  }
}
