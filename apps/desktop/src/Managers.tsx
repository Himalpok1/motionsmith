import type { ContextType, ReactNode } from "react"
import { ManageAssets } from "./assets"
import { ManageStyles } from "./Styles"

// Open the Styles or the Assets page from anywhere in the window.
export function Managers({
  styles,
  assets,
  children,
}: {
  styles: ContextType<typeof ManageStyles>
  assets: ContextType<typeof ManageAssets>
  children: ReactNode
}) {
  return (
    <ManageStyles.Provider value={styles}>
      <ManageAssets.Provider value={assets}>{children}</ManageAssets.Provider>
    </ManageStyles.Provider>
  )
}
