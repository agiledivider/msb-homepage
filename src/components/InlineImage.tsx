import { Media } from './Media'

/** No photo in a text gets taller than this; a tall one gets narrower instead. */
export const INLINE_IMAGE_MAX_H = 420

export type InlineImageMedia = {
  url?: string | null
  alt?: string | null
  width?: number | null
  height?: number | null
  mimeType?: string | null
  aiLabel?: 'none' | 'generated' | 'edited' | null
  focalX?: number | null
  focalY?: number | null
}

/**
 * A photo placed in a rich text: framed like the article cover (rounded),
 * shown whole in its own aspect ratio, capped at INLINE_IMAGE_MAX_H.
 * No caption from the alt text: imported alts are file names or the post
 * title, and screen readers would read it twice.
 */
export function InlineImage({ media }: { media: InlineImageMedia }) {
  const known = Boolean(media.width && media.height)
  const w = known ? (media.width as number) : 4
  const h = known ? (media.height as number) : 3
  const maxWidth = (INLINE_IMAGE_MAX_H * w) / h
  return (
    <figure className="mx-auto my-8" style={{ maxWidth: `${maxWidth}px` }}>
      <Media
        resource={media}
        className="w-full overflow-hidden rounded-[14px]"
        style={{ aspectRatio: `${w} / ${h}` }}
        sizes="(max-width:760px) 100vw, 760px"
      />
    </figure>
  )
}
