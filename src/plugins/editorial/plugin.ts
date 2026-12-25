import type { Config, Field, FieldAccess, Plugin } from 'payload'
import { isReviewer } from '@/access/roles'
import { restoreAsDraftEndpoint } from './endpoints/restoreVersion'
import { makeTransitionEndpoint } from './endpoints/transition'
import { updateManyEndpoint } from './endpoints/updateMany'
import { canReviewField, reviewFields } from './fields'
import { makeFileLive, makeKeepLive, makeKeepLiveOnDelete } from './hooks/keepLive'
import { makeMcpDraftOnly } from './hooks/mcpDraftOnly'
import { makePublishGate } from './hooks/publishGate'
import { makeCheckPublishMany, makeMarkPublishMany } from './hooks/publishMany'
import { makeCheckSeenVersion } from './hooks/seenVersion'
import type { EditorialOptions } from './types'

const hasField = (fields: Field[], name: string): boolean => fields.some((f) => 'name' in f && f.name === name)

const uniq = (arr: string[]): string[] => Array.from(new Set(arr))

/**
 * Editorial workflow: role-based publishing (editor drafts → reviewer approves),
 * per-field edit locks, and a review panel that leans on Payload's built-in
 * version diff. Applies to `options.collections`; injects `roles` into the auth
 * collection. Requires the target collections to support drafts (auto-enabled).
 */
export const editorialWorkflow =
  (options: EditorialOptions): Plugin =>
  (config: Config): Config => {
    if (options.disabled) return config

    const targets = new Set(options.collections)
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

      // 3. lock configured fields to reviewers only
      const locked = new Set(options.lockedFields?.[col.slug] ?? [])
      const fields = col.fields.map((f): Field => {
        if ('name' in f && typeof f.name === 'string' && locked.has(f.name)) {
          const prev = 'access' in f ? f.access : undefined
          const reviewerOnly: FieldAccess = ({ req }) => isReviewer(req.user)
          return { ...f, access: { ...prev, create: reviewerOnly, update: reviewerOnly } } as Field
        }
        return f
      })

      // 4. append review meta + panel, add the gate and keep-live hooks, surface the status column
      return {
        ...col,
        versions,
        fields: [...fields, ...reviewFields()],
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
          ],
          beforeChange: [
            makeCheckSeenVersion(),
            makeCheckPublishMany(),
            ...(col.hooks?.beforeChange ?? []),
            makePublishGate(),
          ],
          afterChange: [...(col.hooks?.afterChange ?? []), makeFileLive()],
          beforeDelete: [...(col.hooks?.beforeDelete ?? []), makeKeepLiveOnDelete()],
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
      collections,
      endpoints: [...(config.endpoints ?? []), makeTransitionEndpoint(targets)],
    }
  }
