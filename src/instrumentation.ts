import type { Instrumentation } from 'next'

/** Next runs this once per server start; the error log (S6.12) needs Node, not the edge runtime. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('./plugins/errorLog/start')).startErrorLog()
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { captureRequestError } = await import('./plugins/errorLog/start')
    captureRequestError(error, request, context)
  }
}
