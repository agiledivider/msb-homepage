import { getSpaceState } from '@/lib/spaceStateSource'

export const dynamic = 'force-dynamic'

/**
 * Open/closed state for the top strip (S1.8), fetched from the SpaceAPI by the
 * server so visitors' browsers never contact status.makerspacebonn.de.
 * `{ state: null }` means unknown: the strip keeps its fallback.
 */
export async function GET() {
  const state = await getSpaceState()
  return Response.json({ state }, { headers: { 'Cache-Control': 'public, max-age=60' } })
}
