import { type SQLiteAdapter, sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { startServerTimer } from '@/lib/serverTimer'
import { isAdmin } from '../editorial/access'
import { fetchCmsMembers, type KanidmCheckConfig, kanidmCheckConfig } from './directory'
import { type Account, type Change, planChanges } from './plan'
import { CheckFailed, type CheckStatus, isDue } from './status'

const accountsFromKanidm = async (payload: Payload): Promise<Account[]> => {
  const { docs } = await payload.find({
    collection: 'users',
    where: { sub: { exists: true } },
    depth: 2, // roles with their permissions, for isAdmin
    pagination: false,
    showHiddenFields: true, // the password hash, only to know whether there is one
  })
  return docs.flatMap((user) =>
    user.sub
      ? {
          id: user.id,
          sub: user.sub,
          roles: (user.roles ?? []).map((r) => (typeof r === 'object' ? r.name : String(r))),
          isAdmin: isAdmin(user),
          hasPassword: Boolean(user.hash),
          ended: Boolean(user.kanidmAccessEndedAt),
        }
      : [],
  )
}

const roleIdsByName = async (payload: Payload, changes: Change[]): Promise<Map<string, number>> => {
  const names = [...new Set(changes.flatMap((c) => c.roles ?? []))]
  if (names.length === 0) return new Map()
  const { docs } = await payload.find({
    collection: 'roles',
    where: { name: { in: names } },
    depth: 0,
    pagination: false,
  })
  const ids = new Map(docs.map((r) => [r.name, r.id]))
  const missing = names.filter((n) => !ids.has(n))
  if (missing.length > 0) throw new CheckFailed('role-missing', missing.join(', '))
  return ids
}

/**
 * All changes or none. Plain SQL in one batch, because Payload's own
 * transactions are off for SQLite unless configured (docs/runtime-traps.md).
 */
async function applyChanges(payload: Payload, changes: Change[], now: Date): Promise<void> {
  const roleIds = await roleIdsByName(payload, changes)
  const db = (payload.db as unknown as SQLiteAdapter).drizzle
  const at = now.toISOString()
  const [first, ...rest] = changes.flatMap(({ id, end, roles }) => [
    db.run(sql`UPDATE users SET updated_at = ${at} WHERE id = ${id}`),
    ...(end ? [db.run(sql`UPDATE users SET kanidm_access_ended_at = ${at} WHERE id = ${id}`)] : []),
    ...(roles
      ? [
          db.run(sql`DELETE FROM users_rels WHERE parent_id = ${id} AND path = 'roles'`),
          ...roles.map((name, i) =>
            db.run(
              sql`INSERT INTO users_rels ("order", parent_id, path, roles_id) VALUES (${i + 1}, ${id}, 'roles', ${roleIds.get(name)})`,
            ),
          ),
        ]
      : []),
  ])
  if (first) await db.batch([first, ...rest])
}

const saveStatus = (payload: Payload, data: CheckStatus) => payload.updateGlobal({ slug: 'kanidmCheck', data })

/** Reads the groups from Kanidm and brings roles and access in line, once a night (S2.15). */
export async function runKanidmCheck(
  payload: Payload,
  config: KanidmCheckConfig,
  now = new Date(),
): Promise<'not-due' | 'ok' | 'failed'> {
  const status = await payload.findGlobal({ slug: 'kanidmCheck' })
  if (!isDue(status.lastOkAt, now)) return 'not-due'
  try {
    // Accounts first: someone who signs in for the first time meanwhile isn't judged by an older answer.
    const accounts = await accountsFromKanidm(payload)
    const changes = planChanges(accounts, await fetchCmsMembers(config))
    await applyChanges(payload, changes, now)
    await saveStatus(payload, { lastOkAt: now.toISOString(), failingSince: null, failure: null, failureDetail: null })
    payload.logger.info(
      { accounts: accounts.length, ended: changes.filter((c) => c.end).map((c) => c.id), changed: changes.length },
      'Kanidm check: done',
    )
    return 'ok'
  } catch (error) {
    const failed = error instanceof CheckFailed ? error : new CheckFailed('save-failed')
    payload.logger.error(
      { reason: failed.reason, detail: failed.detail, ...(failed === error ? {} : { err: error }) },
      'Kanidm check: failed, nothing changed',
    )
    await saveStatus(payload, {
      failingSince: status.failingSince ?? now.toISOString(),
      failure: failed.reason,
      failureDetail: failed.detail,
    })
    return 'failed'
  }
}

const FIRST_RUN_MS = 60_000
const EVERY_MS = 60 * 60_000

/** Asks hourly whether the check is due, so a failed one is retried. Off without KANIDM_CHECK_TOKEN. */
export function startKanidmCheckTimer(payload: Payload, env: NodeJS.ProcessEnv = process.env): boolean {
  const config = kanidmCheckConfig(env)
  if (!config) return false
  return startServerTimer(payload, 'Kanidm check', () => runKanidmCheck(payload, config), FIRST_RUN_MS, EVERY_MS, env)
}
