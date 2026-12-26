import type { ServerProps } from 'payload'
import { isAdmin } from '@/access/roles'
import { ViewNavLink } from '@/components/admin/ViewNavLink'

/** "Backups" in the admin sidebar, for admins only. The view checks rights again. */
export function BackupsNavLink({ payload, user }: ServerProps) {
  if (!isAdmin(user)) return null
  return <ViewNavLink id="nav-backups" href={`${payload.config.routes.admin}/backups`} label="Backups" />
}
