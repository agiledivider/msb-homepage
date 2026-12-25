/** Error messages in the CMS stay until someone closes them. */
import { expect, it, vi } from 'vitest'
import { keepErrorsOpen } from '@/components/admin/keepErrorsOpen'

it('keeps errors open, also after a reload, and leaves the rest alone', () => {
  const error = vi.fn()
  const success = vi.fn()
  const toast = { error: error as (message: string, options?: object) => unknown, success }

  keepErrorsOpen(toast)
  keepErrorsOpen(toast)
  toast.error('Abgelehnt', { description: 'Warum' })

  expect(error).toHaveBeenCalledExactlyOnceWith('Abgelehnt', {
    duration: Number.POSITIVE_INFINITY,
    description: 'Warum',
  })
  expect(toast.success).toBe(success)
})
