import Link from 'next/link'
import { Media } from '@/components/Media'
import { SectionHeading } from '@/components/ui'
import { PHOTO_LINE_POSTS } from '@/lib/latestPosts'
import { postMeta } from '@/lib/postMeta'
import type { Blog } from '@/payload-types'
import { LightBulbs, LightCable } from './LightChain'
import { LightWave } from './LightWave'
import { SwipeRow } from './SwipeRow'

/**
 * The start page's newest blog posts as polaroids pegged to a line, with a
 * chain of coloured lights at Christmas (`lights`, see lib/lightSeason.ts).
 *
 * The drawing is 1164 px wide and never scales: from 1180 px the four polaroids
 * fit side by side, below that the line is a row to swipe with the same geometry.
 */
export function PhotoLine({ posts, lights }: { posts: Blog[]; lights: boolean }) {
  if (posts.length === 0) return null
  // The chain is drawn for exactly four polaroids and trails down beside the last one.
  const lit = lights && posts.length === PHOTO_LINE_POSTS

  const line = (
    <SwipeRow className="-mx-4 -mt-[18px] snap-x snap-mandatory scroll-px-4 overflow-x-auto px-4 pt-[26px] pb-9 [scrollbar-width:none] md:-mx-8 md:scroll-px-8 md:px-8 min-[1180px]:mx-0 min-[1180px]:mt-0 min-[1180px]:overflow-visible min-[1180px]:p-0 min-[1180px]:pb-5">
      <div className="relative w-max min-[1180px]:w-auto">
        <svg
          viewBox="0 0 1164 200"
          width="1164"
          height="200"
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 -left-4 max-w-none overflow-visible min-[1180px]:-left-6 ${lit ? 'z-[2]' : ''}`}
        >
          {/* With lights the drawing lies over the polaroids: the chain hangs in front of them. */}
          {lit ? <LightCable /> : null}
          <path d="M0 13.6Q582 77 1164 13.6" className="fill-none stroke-feld-rand stroke-2" />
          {lit ? <LightBulbs /> : null}
        </svg>
        <ul className="m-0 flex list-none items-start gap-[18px] p-0 min-[1180px]:grid min-[1180px]:grid-cols-4 min-[1180px]:gap-[22px]">
          {posts.map((post) => (
            <PostPolaroid key={post.id} post={post} />
          ))}
        </ul>
      </div>
    </SwipeRow>
  )

  return (
    <section aria-labelledby="fotoleine" className="pt-14">
      <SectionHeading
        tag="FOTOLEINE"
        heading="Aus dem Blog"
        headingId="fotoleine"
        link={{ label: 'alle Beiträge →', url: '/blog' }}
        className="mb-[18px]"
      />
      {lit ? <LightWave>{line}</LightWave> : line}
    </section>
  )
}

/** Each polaroid hangs where the line is at its place, a little crooked. */
const HANG =
  'mt-[19px] -rotate-[1.4deg] nth-2:mt-8 nth-2:rotate-1 nth-3:mt-8 nth-3:-rotate-[.8deg] nth-4:rotate-[1.5deg]'

function PostPolaroid({ post }: { post: Blog }) {
  const cover = typeof post.cover === 'object' ? post.cover : null
  return (
    <li
      className={`group relative w-[270px] flex-none origin-[50%_20px] snap-start pt-9 transition-[rotate] duration-200 motion-safe:hover:rotate-0 min-[1180px]:w-auto ${HANG}`}
    >
      <Peg />
      <div className="border border-creme-edge bg-creme px-2.5 pt-2.5 pb-[18px] shadow-[0_18px_40px_-18px_rgba(0,0,0,.5)]">
        {cover?.url ? (
          <Media resource={cover} className="mb-3 aspect-[4/3] w-full overflow-hidden" sizes="270px" />
        ) : (
          <WrittenNote text={post.excerpt || post.subtitle} />
        )}
        <p className="m-0 px-1 font-mono text-[14px] leading-normal text-stein">
          {postMeta(post, { readingTime: false, shortMonth: true })}
        </p>
        <h3 className="m-0 px-1 pt-1 font-sans text-[17px] leading-[1.3] font-bold text-pretty text-tinte">
          {/* The link's ::after covers the whole polaroid, so its name stays just the title. */}
          <Link
            href={`/blog/${post.slug}`}
            className="text-inherit no-underline decoration-2 underline-offset-2 after:absolute after:inset-0 group-hover:text-green-600 group-hover:underline"
          >
            {post.title}
          </Link>
        </h3>
      </div>
    </li>
  )
}

/** A post without a photo hangs there as a sheet with its first lines. */
function WrittenNote({ text }: { text?: string | null }) {
  if (!text) return null
  return (
    <div className="mb-3 aspect-[4/3] overflow-hidden border border-creme-edge bg-white px-4 py-3.5">
      <p className="m-0 line-clamp-6 text-[16px] leading-normal text-tinte">{text}</p>
    </div>
  )
}

function Peg() {
  return (
    <svg
      viewBox="0 0 16 44"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="absolute -top-1 left-[calc(50%_-_8px)] z-[1] h-[50px] w-4 stroke-stein stroke-[.8]"
    >
      <path d="M3 1h4v42H5L2 38V4z" className="fill-peg" />
      <path d="M9 1h4l1 3v34l-3 5H9z" className="fill-peg" />
      <path d="M1 17h14v3H1z" className="fill-peg-wire" />
    </svg>
  )
}
