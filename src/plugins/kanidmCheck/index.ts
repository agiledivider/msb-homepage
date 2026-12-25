import type { Config, GlobalConfig, Plugin } from 'payload'
import { adminOnly } from '@/access/admin'
import { FAILURE_REASONS } from './status'

/** The last result of the nightly check. Written by the check only, shown by KanidmCheckNotice. */
const KanidmCheck: GlobalConfig = {
  slug: 'kanidmCheck',
  label: 'Prüfung mit Kanidm',
  admin: { hidden: true },
  access: { read: adminOnly, update: () => false },
  fields: [
    { name: 'lastOkAt', type: 'date' },
    { name: 'failingSince', type: 'date' },
    { name: 'failure', type: 'select', options: [...FAILURE_REASONS] },
    { name: 'failureDetail', type: 'text' },
  ],
}

/**
 * Nightly check with Kanidm (S2.15): someone removed from the CMS groups there
 * is out of the CMS by the next day. This adds the stored result and the notice
 * on the start page; the timer starts in payload.config.ts (`onInit`).
 */
export const kanidmCheck =
  (): Plugin =>
  (config: Config): Config => ({
    ...config,
    globals: [...(config.globals ?? []), KanidmCheck],
    admin: {
      ...config.admin,
      components: {
        ...config.admin?.components,
        beforeDashboard: [
          '/plugins/kanidmCheck/components/KanidmCheckNotice#KanidmCheckNotice',
          ...(config.admin?.components?.beforeDashboard ?? []),
        ],
      },
    },
  })
