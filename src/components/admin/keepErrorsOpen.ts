type ErrorToast = (message: never, options?: { duration?: number }) => unknown

const STICKY = Symbol.for('msb.stickyErrors')

/** Makes error messages stay until they are closed. Safe to call again (dev reloads). */
export function keepErrorsOpen(toast: { error: unknown }): void {
  const show = toast.error as ErrorToast & { [STICKY]?: true }
  if (show[STICKY]) return
  const sticky: ErrorToast = (message, options) => show(message, { duration: Number.POSITIVE_INFINITY, ...options })
  toast.error = Object.assign(sticky, { [STICKY]: true as const })
}
