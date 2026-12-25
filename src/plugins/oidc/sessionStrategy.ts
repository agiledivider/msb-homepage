import { errors, jwtVerify } from 'jose'
import { type AuthStrategy, extractJWT, type Payload } from 'payload'
import { z } from 'zod'
import { accessEnded } from './accessEnded'

/** A compact JWS: three base64url parts. Everything else can't be a login token. */
const COMPACT_JWS = /^[\w-]+\.[\w-]+\.[\w-]*$/

const LoginToken = z.object({
  id: z.union([z.number(), z.string()]),
  collection: z.literal('users'),
  email: z.string().min(1),
})
type LoginToken = z.infer<typeof LoginToken>

/** The login in a token this CMS signed; null for expired, forged or foreign ones. */
async function readToken(token: string, payload: Payload): Promise<LoginToken | null> {
  // Claude's MCP key also arrives as `Authorization: Bearer …` and is no JWT.
  if (!COMPACT_JWS.test(token)) return null
  try {
    const verified = await jwtVerify(token, new TextEncoder().encode(payload.secret), { algorithms: ['HS256'] })
    return LoginToken.safeParse(verified.payload).data ?? null
  } catch (error) {
    if (!(error instanceof errors.JOSEError)) throw error
    if (!(error instanceof errors.JWTExpired)) payload.logger.warn({ reason: error.code }, 'CMS login token refused')
    return null
  }
}

/**
 * Who is behind a login cookie, asked on every request (S2.12).
 *
 * Replaces payload-oauth2's own strategy (1.0.21), which looks the user up by
 * email and creates the account when it is gone, so deleting someone didn't
 * keep them out. Here only an existing account counts, and both its number and
 * its email must match: SQLite gives a deleted account's number to the next
 * one, and a changed email needs a new sign-in with Kanidm. So does access the
 * nightly check with Kanidm has ended (S2.15).
 */
export const authenticateLogin =
  (strategyName: string): AuthStrategy['authenticate'] =>
  async ({ headers, payload }) => {
    const token = extractJWT({ headers, payload })
    const login = token ? await readToken(token, payload) : null
    if (!login) return { user: null }
    const { docs } = await payload.find({
      collection: 'users',
      where: { and: [{ id: { equals: login.id } }, { email: { equals: login.email } }] },
      limit: 1,
      pagination: false,
    })
    const user = docs[0]
    if (!user || accessEnded(user)) return { user: null }
    return { user: { ...user, collection: 'users', _strategy: strategyName } }
  }
