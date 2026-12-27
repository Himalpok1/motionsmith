import { useContext, useState } from "react"
import { CubeIcon } from "@hugeicons/core-free-icons"
import { Icon } from "./Icon"
import {
  fileSrc,
  kindName,
  ManageAssets,
  useStyleAssets,
  type StyleAsset,
} from "./assets"

// Drawings have no background of their own. The checks show where they end,
// and neither black nor white gets lost on them.
export function AssetArt({
  asset,
  media,
}: {
  asset?: StyleAsset
  media?: string
}) {
  const [failed, fail] = useState("")
  const src = asset && fileSrc(asset, media ?? asset.files[0].media)
  return (
    <span className="asset-art" data-kind={asset?.kind}>
      {src && src !== failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => fail(src)}
        />
      ) : (
        <Icon icon={CubeIcon} size={20} />
      )}
    </span>
  )
}
export function AssetArtFor({ id }: { id: string }) {
  const { assets } = useStyleAssets()
  return <AssetArt asset={assets.find((a) => a.id === id)} />
}

export function AssetTile({
  asset,
  ...props
}: { asset: StyleAsset } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      title={asset.summary || undefined}
      {...props}
      className="asset-tile"
      data-asset={asset.id}
    >
      <AssetArt asset={asset} />
      <span className="tile-copy">
        <b>{asset.name}</b>
        <small>
          {asset.files.length > 1
            ? asset.files.length + " versions"
            : kindName(asset.kind)}
        </small>
      </span>
    </button>
  )
}

// What an agent kept while it made a video, under its reply.
export function SavedAssets({
  saved,
}: {
  saved: { id: string; name: string }[]
}) {
  const manage = useContext(ManageAssets)
  const { assets } = useStyleAssets()
  const kept = saved.filter((s) => assets.some((a) => a.id === s.id))
  if (!kept.length) return null
  return (
    <div className="saved-assets" role="group" aria-label="Saved to Assets">
      <span>Saved to Assets</span>
      {kept.map(({ id, name }) => (
        <button
          key={id}
          title={"Open " + name + " in Assets"}
          onClick={() => manage({ asset: id })}
        >
          <AssetArtFor id={id} />
          {assets.find((a) => a.id === id)!.name}
        </button>
      ))}
    </div>
  )
}
