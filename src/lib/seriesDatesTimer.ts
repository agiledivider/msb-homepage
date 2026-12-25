import type { Payload } from 'payload'
import { generateSeriesDates } from './seriesDates'
import { startServerTimer } from './serverTimer'

const FIRST_RUN_MS = 5 * 60_000
const EVERY_MS = 6 * 60 * 60_000

/** Keeps the series' dates topped up while the site runs (S5.38): a few minutes after start, then every few hours. */
export const startSeriesDatesTimer = (payload: Payload, env: NodeJS.ProcessEnv = process.env): boolean =>
  startServerTimer(payload, 'series dates', () => generateSeriesDates(payload), FIRST_RUN_MS, EVERY_MS, env)
