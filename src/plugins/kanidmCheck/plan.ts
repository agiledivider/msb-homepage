import { ADMIN_ROLE } from '../oidc/roleMapping'
import { CheckFailed } from './status'

/** A CMS account that has signed in with Kanidm. */
export type Account = {
  id: number
  /** The person's Kanidm uuid. */
  sub: string
  roles: string[]
  isAdmin: boolean
  hasPassword: boolean
  /** An earlier check already ended this account's access. */
  ended: boolean
}

/** `roles`: the new role names, absent when they stay. `end`: login and AI keys stop working. */
export type Change = { id: number; end: boolean; roles?: string[] }

/** Never end this many accounts at once if they are also more than half of all. */
const MANY = 3

const sameRoles = (a: string[], b: string[]) => a.length === b.length && a.every((r) => b.includes(r))

function changeFor(account: Account, members: Map<string, string[]>): Change | null {
  // Only a new sign-in brings an ended account back; it sets the roles as well.
  if (account.ended) return null
  const roles = members.get(account.sub.toLowerCase()) ?? []
  // Could be the emergency admin for PASSWORD_LOGIN=on: keeps the admin role, but Kanidm login
  // and keys end. If they are still in a group, their next sign-in gives them its role.
  if (account.hasPassword && account.isAdmin && !roles.includes(ADMIN_ROLE)) return { id: account.id, end: true }
  if (roles.length === 0) return { id: account.id, end: true, roles }
  return sameRoles(account.roles, roles) ? null : { id: account.id, end: false, roles }
}

/** What has to change so the CMS matches Kanidm. Throws `too-many` instead of locking most people out. */
export function planChanges(accounts: Account[], members: Map<string, string[]>): Change[] {
  const changes = accounts.flatMap((a) => changeFor(a, members) ?? [])
  const ending = changes.filter((c) => c.end).length
  const active = accounts.filter((a) => !a.ended).length
  if (ending >= MANY && ending * 2 > active) throw new CheckFailed('too-many', `${ending} von ${active}`)
  return changes
}
