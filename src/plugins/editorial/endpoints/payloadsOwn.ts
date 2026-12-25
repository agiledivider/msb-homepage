import type { Endpoint, PayloadRequest } from 'payload'

/** Payload's own handler for a route one of our endpoints stands in front of. */
export const payloadsOwn = (req: PayloadRequest, ours: Endpoint): Endpoint['handler'] => {
  const slug = String(req.routeParams?.collection)
  const endpoints = req.payload.collections[slug as 'blog'].config.endpoints || []
  const own = endpoints.filter((e) => e.path === ours.path && e.method === ours.method).at(-1)
  if (!own || own === ours) throw new Error(`no ${ours.method} ${ours.path} route for ${slug}`)
  return own.handler
}
