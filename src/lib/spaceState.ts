import { z } from 'zod'

/**
 * Live opening state from the MakerSpace's SpaceAPI (status.makerspacebonn.de),
 * shown in the top strip. The API returns only open/closed and an optional
 * "open until"; regular hours are not part of it (checked 2026-11-22).
 *
 * Only the server talks to the SpaceAPI (src/lib/spaceStateSource.ts); browsers
 * ask this site's STATUS_ENDPOINT, so no visitor IP reaches the status host (S1.8).
 */
export const SPACE_API = 'https://status.makerspacebonn.de/api/spaceapi'
export const STATUS_ENDPOINT = '/status.json'

const SpaceStateSchema = z.object({
  open: z.boolean(),
  openUntil: z.string().min(1).optional(),
  message: z.string().optional(),
})
const SpaceApiSchema = z.object({ state: SpaceStateSchema })

export type SpaceState = z.infer<typeof SpaceStateSchema>

/** Parses a SpaceAPI response body; returns null if it doesn't match. */
export function parseSpaceApi(body: unknown): SpaceState | null {
  const parsed = SpaceApiSchema.safeParse(body)
  return parsed.success ? parsed.data.state : null
}

const StatusResponseSchema = z.object({ state: SpaceStateSchema.nullable() })

/** Parses this site's STATUS_ENDPOINT body; null for unknown or malformed. */
export function parseStatusResponse(body: unknown): SpaceState | null {
  const parsed = StatusResponseSchema.safeParse(body)
  return parsed.success ? parsed.data.state : null
}

/** German labels mirroring the original SpaceAPI iframe script (short = mobile, full = desktop). */
export function stateLabels(state: SpaceState): { short: string; full: string } {
  if (!state.open) return { short: 'Geschlossen', full: 'Der MakerSpace ist geschlossen' }
  if (state.openUntil)
    return {
      short: `Für Mitglieder bis ${state.openUntil} geöffnet.`,
      full: `Der MakerSpace ist für Mitglieder bis ${state.openUntil} geöffnet.`,
    }
  return { short: 'Für Mitglieder geöffnet', full: 'Der MakerSpace ist für Mitglieder geöffnet' }
}
