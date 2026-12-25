import type { ServerProps } from 'payload'
import { isAdmin } from '@/plugins/editorial/access'
import { kanidmEnabled } from '@/plugins/oidc'
import { kanidmCheckConfig } from '../directory'
import { checkNotice } from '../status'

/** Start page, admins only: the nightly check with Kanidm failed, is overdue or isn't set up. */
export async function KanidmCheckNotice({ payload, user: sessionUser }: ServerProps) {
  if (!kanidmEnabled || !sessionUser) return null
  // The dashboard's user carries its roles as bare IDs (see ReviewDashboard).
  const user = await payload.findByID({ collection: 'users', id: sessionUser.id, depth: 2 })
  if (!isAdmin(user)) return null

  const configured = kanidmCheckConfig(process.env) !== null
  const status = await payload.findGlobal({ slug: 'kanidmCheck' })
  const notice = checkNotice({ kanidm: kanidmEnabled, configured }, status, new Date())
  if (!notice) return null
  return (
    <section
      style={{
        marginBottom: 24,
        padding: '14px 18px',
        border: '1px solid var(--theme-warning-500)',
        borderRadius: 8,
        background: 'var(--theme-warning-50)',
      }}
    >
      <h2 style={{ margin: '0 0 6px', fontSize: 16, lineHeight: 1.35 }}>{notice.title}</h2>
      {notice.lines.map((line) => (
        <p key={line} style={{ margin: '4px 0 0', fontSize: 14, maxWidth: '80ch' }}>
          {line}
        </p>
      ))}
    </section>
  )
}
