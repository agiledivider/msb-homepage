import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import type { ReactNode } from 'react'
import { isCmsUser } from '@/access/admin'

/** The frame of the help pages: CMS users only, inside the admin's own layout. `path` is below /admin. */
export function HelpPage({
  initPageResult,
  params,
  searchParams,
  path,
  children,
}: AdminViewServerProps & { path: string; children: ReactNode }) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const admin = req.payload.config.routes.admin
  // Payload doesn't guard custom views: without a CMS login, go to the login page and come back.
  if (!isCmsUser(req.user)) redirect(`${admin}/login?redirect=${encodeURIComponent(`${admin}${path}`)}`)

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <div className="msb-help">{children}</div>
      </Gutter>
    </DefaultTemplate>
  )
}
