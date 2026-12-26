import type { ServerProps } from 'payload'
import { isAdmin } from '@/access/roles'
import { ViewNavLink } from '@/components/admin/ViewNavLink'

/** "Fehler" in the admin sidebar, for admins only. The view checks rights again. */
export function ErrorsNavLink({ payload, user }: ServerProps) {
  if (!isAdmin(user)) return null
  return <ViewNavLink id="nav-fehler" href={`${payload.config.routes.admin}/fehler`} label="Fehler" />
}
