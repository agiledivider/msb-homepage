import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import type { ReactElement } from 'react'
import { isToolIcon } from '@/blocks/Workshops/icons'
import { ToolIcon } from '@/blocks/Workshops/ToolIcon'
import type { Workshop } from '@/payload-types'
import { CARD_SIZE } from './size'

/**
 * The picture a chat shows for a shared workshop link when the editor chose no
 * photo (S10.5): our paper with its grid, the logo, the workshop's drawing and
 * its name. Always light, like a print. The renderer knows neither our CSS nor
 * web fonts, so colours, font and logo are read from the files the site uses.
 */

const PADDING = 72
const LOGO = { width: 503, height: 76 } // the file is 1059 × 160
const NAME_HEIGHT = 370 // below the logo
const TOOL = { width: 200, height: 480 } // ToolIcon draws in 100 × 240

const projectFile = (...parts: string[]) => readFile(path.join(process.cwd(), ...parts))

type Assets = { font: Buffer; logo: string; colours: Map<string, string> }
let assets: Promise<Assets> | undefined

async function readAssets(): Promise<Assets> {
  const [font, logo, css] = await Promise.all([
    projectFile('src/lib/workshopCard/Archivo-Black.ttf'),
    projectFile('public/logo/logo-horizontal-no-claim.png'),
    projectFile('src/styles/globals.css'),
  ])
  // The first block with a token is @theme, the light palette; dark mode comes later in the file.
  const tokens = [...css.toString('utf8').matchAll(/(--color-[\w-]+):\s*(#[0-9a-f]{6});/gi)].reverse()
  return {
    font,
    logo: `data:image/png;base64,${logo.toString('base64')}`,
    colours: new Map(tokens.flatMap(([, name, hex]) => (name && hex ? [[name, hex]] : []))),
  }
}

function loadAssets(): Promise<Assets> {
  assets ??= readAssets().catch((error) => {
    assets = undefined // try again with the next request
    throw error
  })
  return assets
}

/** Advance widths of Archivo Black in em, roughly; the renderer can't measure before it draws. */
const LETTERS: [RegExp, number][] = [
  [/\s/, 0.18],
  [/[fijlI.,:;!'|()-]/, 0.38],
  [/[rt]/, 0.44],
  [/[mwMW]/, 1],
  [/[\p{Lu}&]/u, 0.82],
]
const widthOf = (text: string) =>
  [...text].reduce((sum, letter) => sum + (LETTERS.find(([kind]) => kind.test(letter))?.[1] ?? 0.67), 0)

const LINE_HEIGHT = 1.05
const SIZES = { largest: 112, smallest: 40, step: 4 }

/** The largest size at which every word fits a line and all lines fit the box; the smallest breaks long words. */
export function nameSize(name: string, box: { width: number; height: number }): number {
  const words = (name.match(/[^\s-]+-?\s*|-/g) ?? []).map(widthOf)
  const fits = (size: number) => {
    let lines = 1
    let filled = 0
    for (const word of words) {
      if (word * size > box.width) return false
      if ((filled + word) * size > box.width) {
        lines++
        filled = 0
      }
      filled += word
    }
    return lines * size * LINE_HEIGHT <= box.height
  }
  let size = SIZES.largest
  while (size > SIZES.smallest && !fits(size)) size -= SIZES.step
  return size
}

/** Without emoji and foreign scripts: for those the renderer would ask servers of others for a font. */
const printable = (name: string) =>
  name
    .replace(/[^\p{Script=Latin}\p{N}\p{P}\s+°€=<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

async function toolPicture(name: Workshop['icon'], colours: Map<string, string>): Promise<string | undefined> {
  if (!isToolIcon(name)) return undefined
  // Loaded late: Next refuses a plain import of the server renderer in app code.
  const { renderToStaticMarkup } = await import('react-dom/server')
  const svg = renderToStaticMarkup(<ToolIcon name={name} />)
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    // What Tailwind does on the page: the second pass draws outlines only.
    .replace('<defs>', '<style>g[opacity] * { fill: none }</style><defs>')
    .replace(/var\((--color-[\w-]+)\)/g, (_, token: string) => colours.get(token) ?? 'none')
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

export async function workshopCard(w: Pick<Workshop, 'title' | 'icon'>): Promise<ImageResponse> {
  const { font, logo, colours } = await loadAssets()
  const colour = (token: string) => colours.get(`--color-${token}`)
  const tool = await toolPicture(w.icon, colours)
  const name = printable(w.title)
  const room = CARD_SIZE.width - 2 * PADDING - (tool ? TOOL.width + 80 : 0)
  const grid = colour('raster')

  const card: ReactElement = (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: PADDING,
        backgroundColor: colour('paper'),
        backgroundImage: `linear-gradient(${grid} 2px, transparent 2px), linear-gradient(90deg, ${grid} 2px, transparent 2px)`,
        backgroundSize: '54px 54px',
        borderBottom: `20px solid ${colour('brand')}`,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', width: room, height: '100%' }}>
        {/* biome-ignore lint/performance/noImgElement: drawn by next/og, not by a browser */}
        <img src={logo} alt="" width={LOGO.width} height={LOGO.height} />
        <div
          style={{
            display: 'flex',
            flexGrow: 1,
            alignItems: 'center',
            fontFamily: 'Archivo',
            fontSize: nameSize(name, { width: room, height: NAME_HEIGHT }),
            lineHeight: LINE_HEIGHT,
            wordBreak: 'break-word',
            color: colour('ink'),
          }}
        >
          {name}
        </div>
      </div>
      {tool ? (
        // biome-ignore lint/performance/noImgElement: drawn by next/og, not by a browser
        <img src={tool} alt="" width={TOOL.width} height={TOOL.height} style={{ transform: 'rotate(-6deg)' }} />
      ) : null}
    </div>
  )

  return new ImageResponse(card, {
    ...CARD_SIZE,
    fonts: [{ name: 'Archivo', data: new Uint8Array(font).buffer, weight: 900, style: 'normal' }],
    // Not Next's default of a year: a workshop can be renamed or taken offline.
    headers: { 'Cache-Control': 'public, max-age=3600' },
  })
}
