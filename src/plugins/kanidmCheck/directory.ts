/**
 * Who is in the CMS groups, read from Kanidm with a service account (S2.15).
 *
 * One search returns the three groups and everybody in them, nested groups
 * included, so the answer is one consistent picture. The service account needs
 * the built-in group `idm_mail_servers`, which can only read. Checked against a
 * real Kanidm 1.12.1 on 2026-12-25 (docs/runtime-traps.md).
 */
import { z } from 'zod'
import { kanidmFetch } from '../oidc/http'
import { mapClaimToRoleNames } from '../oidc/roleMapping'
import { CheckFailed } from './status'

export type KanidmCheckConfig = { issuer: string; clientId: string; token: string }

/** All three settings, or null: the check is off. */
export function kanidmCheckConfig(env: Record<string, string | undefined>): KanidmCheckConfig | null {
  const issuer = env.KANIDM_ISSUER?.trim().replace(/\/+$/, '')
  const clientId = env.KANIDM_CLIENT_ID?.trim()
  const token = env.KANIDM_CHECK_TOKEN?.trim()
  return issuer && clientId && token ? { issuer, clientId, token } : null
}

/** Kanidm group → `cms_roles` value, as scripts/kanidm-setup.sh sets the claim map up. */
const claimByGroup = (clientId: string): Record<string, string> => ({
  [`dienst_${clientId}`]: 'editor',
  [`dienst_${clientId}_reviewer`]: 'reviewer',
  [`dienst_${clientId}_admin`]: 'admin',
})

/** Every Kanidm attribute is a list; one without values is left out. */
const Entry = z.object({ attrs: z.record(z.string(), z.array(z.string())) })
const Answer = z.object({ entries: z.array(Entry) })
type Attrs = z.infer<typeof Entry>['attrs']

/** Header-safe; anything else would make fetch throw an error that quotes the token. */
const TOKEN = /^[\w.~+/=-]+$/

async function search(config: KanidmCheckConfig, groups: string[]): Promise<Attrs[]> {
  if (!TOKEN.test(config.token)) throw new CheckFailed('token-refused')
  const filter = { or: groups.flatMap((g) => [{ eq: ['name', g] }, { eq: ['memberof', g] }]) }
  let res: Response
  try {
    res = await kanidmFetch(`${config.issuer}/v1/raw/search`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter }),
    })
  } catch {
    throw new CheckFailed('unreachable')
  }
  if (res.status === 401 || res.status === 403) throw new CheckFailed('token-refused')
  if (res.status >= 500) throw new CheckFailed('unreachable', `HTTP ${res.status}`)
  if (!res.ok) throw new CheckFailed('bad-answer', `HTTP ${res.status}`)
  const answer = Answer.safeParse(await res.json().catch(() => null))
  if (!answer.success) throw new CheckFailed('bad-answer')
  return answer.data.entries.map((e) => e.attrs)
}

const is = (entry: Attrs, kind: 'group' | 'person') => entry.class?.includes(kind) ?? false

/** Person's uuid (= the `sub` of their sign-in) → CMS role names. Throws CheckFailed on any doubt. */
export async function fetchCmsMembers(config: KanidmCheckConfig): Promise<Map<string, string[]>> {
  const claims = claimByGroup(config.clientId)
  const entries = await search(config, Object.keys(claims))
  const groups = entries.filter((e) => is(e, 'group'))

  // Kanidm leaves out what is missing and what the account may not see, without an error.
  const missing = Object.keys(claims).filter((name) => !groups.some((g) => g.name?.[0] === name))
  if (missing.length > 0) throw new CheckFailed('groups-missing', missing.join(', '))
  const visible = new Set(entries.flatMap((e) => e.spn ?? []))
  if (groups.some((g) => g.member?.some((spn) => !visible.has(spn)))) throw new CheckFailed('bad-answer')

  // `memberof` names groups as "name@domain" and includes nested membership.
  const claimBySpn = new Map(groups.map((g) => [g.spn?.[0], claims[g.name?.[0] ?? '']]))
  const members = new Map<string, string[]>()
  for (const person of entries.filter((e) => is(e, 'person'))) {
    const uuid = person.uuid?.[0]
    const roles = mapClaimToRoleNames((person.memberof ?? []).map((spn) => claimBySpn.get(spn)))
    if (!uuid || roles.length === 0) throw new CheckFailed('bad-answer')
    members.set(uuid.toLowerCase(), roles)
  }
  if (members.size === 0) throw new CheckFailed('no-members')
  return members
}
