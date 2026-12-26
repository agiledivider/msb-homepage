import type { CollectionConfig, Config, Field, Plugin } from 'payload'
import { restoreAsDraftEndpoint } from './endpoints/restoreVersion'
import { makeTransitionEndpoint } from './endpoints/transition'
import { updateManyEndpoint } from './endpoints/updateMany'
import { canReviewField, reviewFields } from './fields'
import { makeForgetSchedule, makeHoldUntilDate, makeKeepOriginalDate, makeTrackSchedule } from './hooks/holdUntilDate'
import { makeFileLive, makeKeepLive, makeKeepLiveOnDelete } from './hooks/keepLive'
import { makeMcpDraftOnly } from './hooks/mcpDraftOnly'
import { makePublishGate } from './hooks/publishGate'
import { makeCheckPublishMany, makeMarkPublishMany } from './hooks/publishMany'
import { makeCheckSeenVersion } from './hooks/seenVersion'
import { startPublishDueTimer } from './publishDue'
import { scheduledPublications } from './schedule'
import type { EditorialOptions } from './types'

const hasField = (fields: Field[], name: string): boolean => fields.some((f) => 'name' in f && f.name === name)

/** A publication date makes an entry one that can be planned (S5.22). */
const canSchedule = (col: CollectionConfig): boolean => hasField(col.fields, 'publishedAt')

const uniq = (arr: string[]): string[] => Array.from(new Set(arr))

/**
 * Editorial workflow: role-based publishing (editor drafts → reviewer approves),
 * a review panel that leans on Payload's built-in version diff, and planned
 * publications for collections with a `publishedAt` date. Applies to
 * `options.collections`; injects `roles` into the auth collection. Requires the
 * target collections to support drafts (auto-enabled).
 */
export const editorialWorkflow =
  (options: EditorialOptions): Plugin =>
  (config: Config): Config => {
    if (options.disabled) return config

    const targets = new Set(options.collections)
    const planned = (config.collections ?? []).filter((c) => targets.has(c.slug) && canSchedule(c)).map((c) => c.slug)
    const authSlug = config.admin?.user ?? 'users'

    const collections = (config.collections ?? []).map((col) => {
      // 1. inject the `canReview` flag into the auth collection (for the review UI)
      if (col.slug === authSlug) {
        return hasField(col.fields, 'canReview') ? col : { ...col, fields: [...col.fields, canReviewField()] }
      }

      if (!targets.has(col.slug)) return col

      // 2. ensure drafts (needed for the version diff)
      const current = typeof col.versions === 'object' ? col.versions : {}
      const versions = { ...current, drafts: current.drafts ?? true }

      // 3. append review meta + panel, add the gate and keep-live hooks, surface the status column
      return {
        ...col,
        versions,
        fields: [...col.fields, ...reviewFields()],
        admin: {
          ...col.admin,
          defaultColumns: uniq([...(col.admin?.defaultColumns ?? []), 'reviewStatus']),
          // the publish button says what it does for this user (submit vs. publish)
          components: {
            ...col.admin?.components,
            edit: {
              ...col.admin?.components?.edit,
              PublishButton: '/plugins/editorial/components/PublishButton#PublishButton',
              UnpublishButton: '/plugins/editorial/components/UnpublishButton#UnpublishButton',
              // the review status sits in the controls bar, in reach with the live preview open
              beforeDocumentControls: [
                '/plugins/editorial/components/ReviewPanel#ReviewPanel',
                ...(col.admin?.components?.edit?.beforeDocumentControls ?? []),
              ],
            },
          },
        },
        hooks: {
          ...col.hooks,
          beforeOperation: [
            ...(col.hooks?.beforeOperation ?? []),
            makeMcpDraftOnly(),
            makeKeepLive(),
            makeMarkPublishMany(),
            ...(canSchedule(col) ? [makeHoldUntilDate()] : []),
          ],
          beforeChange: [
            makeCheckSeenVersion(),
            makeCheckPublishMany(),
            ...(col.hooks?.beforeChange ?? []),
            makePublishGate(),
            ...(canSchedule(col) ? [makeKeepOriginalDate()] : []),
          ],
          afterChange: [
            ...(col.hooks?.afterChange ?? []),
            makeFileLive(),
            ...(canSchedule(col) ? [makeTrackSchedule()] : []),
          ],
          beforeDelete: [...(col.hooks?.beforeDelete ?? []), makeKeepLiveOnDelete()],
          afterDelete: [...(col.hooks?.afterDelete ?? []), ...(canSchedule(col) ? [makeForgetSchedule()] : [])],
        },
        // before Payload's own routes, which are appended when the config is sanitized
        endpoints: [restoreAsDraftEndpoint, updateManyEndpoint, ...(col.endpoints || [])],
      }
    })

    return {
      ...config,
      admin: {
        ...config.admin,
        components: {
          ...config.admin?.components,
          beforeDashboard: [
            ...(config.admin?.components?.beforeDashboard ?? []),
            '/plugins/editorial/components/ReviewDashboard#ReviewDashboard',
          ],
        },
      },
      collections: [...collections, scheduledPublications(planned)],
      onInit: async (payload) => {
        await config.onInit?.(payload)
        startPublishDueTimer(payload)
      },
      endpoints: [...(config.endpoints ?? []), makeTransitionEndpoint(targets)],
    }
  }
