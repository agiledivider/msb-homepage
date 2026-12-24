import type { CSSProperties } from 'react'
import { BULBS, type Bulb, CABLE, CABLE_IN_FRONT, type LightColour } from './lightChainShape'

const COLOUR: Record<LightColour, string> = {
  red: 'text-light-red',
  yellow: 'text-light-yellow',
  green: 'text-light-green',
  blue: 'text-light-blue',
  orange: 'text-light-orange',
}
const COLOURS = Object.keys(COLOUR) as LightColour[]
const glowId = (colour: LightColour) => `light-glow-${colour}`

const CABLE_STROKE = 'fill-none stroke-green-deep stroke-[2.4] [stroke-linecap:round] dark:stroke-mat-line'
/** One wave after LightWave sets `data-lit`: over within 4.4 s, none with reduced motion. */
const DIM = 'motion-safe:group-data-lit/lights:animate-bulb-dim'
const SWING = 'motion-safe:group-data-lit/lights:animate-bulb-swing'

/** The cable where it passes behind the line; draw it before the line. */
export function LightCable() {
  return <path d={CABLE} className={CABLE_STROKE} />
}

/** The cable where it passes in front of the line, and the bulbs; draw them after the line. */
export function LightBulbs() {
  return (
    <>
      <defs>
        {COLOURS.map((colour) => (
          <radialGradient key={colour} id={glowId(colour)} className={COLOUR[colour]}>
            <stop offset=".25" stopColor="currentColor" stopOpacity=".6" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      <path d={CABLE_IN_FRONT} className={CABLE_STROKE} />
      {BULBS.map((bulb) => (
        <LightBulb key={`${bulb.x} ${bulb.y}`} bulb={bulb} />
      ))}
    </>
  )
}

function LightBulb({ bulb: { colour, x, y, tilt, scale, delay, swing } }: { bulb: Bulb }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${scale})`}>
      <g
        className={`${COLOUR[colour]} ${SWING}`}
        style={{ '--bulb-delay': `${delay}s`, '--bulb-swing': `${swing}deg` } as CSSProperties}
      >
        <circle cy="15" r="17" fill={`url(#${glowId(colour)})`} className={`opacity-75 dark:opacity-100 ${DIM}`} />
        <path d="M-3-1h6v7h-6z" className="fill-light-cap dark:fill-peg-wire" />
        <path d="M0 5c4 0 6 4 6 8 0 5-3 9-6 12-3-3-6-7-6-12 0-4 2-8 6-8z" className={`fill-current ${DIM}`} />
        <path
          d="M-2.5 10c.3-1.4 1-2.3 2-2.6"
          className="fill-none stroke-white stroke-[1.5] opacity-85 [stroke-linecap:round]"
        />
      </g>
    </g>
  )
}
