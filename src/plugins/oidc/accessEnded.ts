import { APIError } from 'payload'

type MaybeEnded = { kanidmAccessEndedAt?: string | null; roles?: unknown[] | null }

/** The nightly check found this person without their Kanidm rights (S2.15). A new Kanidm sign-in lifts it. */
export const accessEnded = (user: MaybeEnded): boolean => Boolean(user.kanidmAccessEndedAt)

/**
 * Users `beforeLogin` + `refresh` hook. With PASSWORD_LOGIN=on, Payload's own
 * login check runs beside ours and doesn't know about ended access, so new and
 * renewed logins are refused here. An ended account that still has roles is the
 * emergency admin (kanidmCheck/plan.ts) and may use its password.
 */
export const refuseEndedAccess = ({ user }: { user: unknown }): void => {
  const account = user as MaybeEnded
  if (accessEnded(account) && !account.roles?.length) {
    throw new APIError('Dieses Konto ist in Kanidm in keiner CMS-Gruppe mehr.', 403, null, true)
  }
}
