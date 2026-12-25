/**
 * Who can see which user data (Tier B, Payload Local API on a throwaway SQLite DB).
 *
 * Logged-in users see each other's names (lock dialog, "Geprüft von"), but an
 * email address or Kanidm subject is only visible to its owner and to admins.
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
let editor: Record<string, unknown>
let colleagueId: string | number

const asUser = async (id: string | number) => ({
  ...(await payload.findByID({ collection: 'users', id, depth: 2 })),
  collection: 'users',
})

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()

  const editorDoc = await payload.create({
    collection: 'users',
    data: { email: 'vis-editor@test.de', password: 'local-password', name: 'Erika Editor' } as never,
  })
  const colleague = await payload.create({
    collection: 'users',
    data: {
      email: 'vis-colleague@test.de',
      password: 'local-password',
      name: 'Karl Kollege',
      sub: 'kanidm-karl',
    } as never,
  })
  colleagueId = colleague.id
  editor = await asUser(editorDoc.id)
})

describe('user visibility', () => {
  it("shows a colleague's name but not their email or Kanidm subject", async () => {
    const seen = (await payload.findByID({
      collection: 'users',
      id: colleagueId,
      user: editor,
      overrideAccess: false,
    })) as unknown as Record<string, unknown>

    expect(seen.name).toBe('Karl Kollege')
    expect(seen.email).toBeUndefined()
    expect(seen.sub).toBeUndefined()
  })

  it('shows users their own email', async () => {
    const self = (await payload.findByID({
      collection: 'users',
      id: editor.id as string | number,
      user: editor,
      overrideAccess: false,
    })) as unknown as Record<string, unknown>

    expect(self.email).toBe('vis-editor@test.de')
  })

  it('shows anonymous visitors no users at all', async () => {
    await expect(payload.find({ collection: 'users', overrideAccess: false })).rejects.toThrow()
  })
})

// Kanidm sign-in finds the CMS account by its email address, so whoever can
// change their own could move into the account of someone who hasn't signed in yet.
describe('changing an email address (S2.12)', () => {
  const update = (id: unknown, data: Record<string, unknown>, user: Record<string, unknown>) =>
    payload.update({
      collection: 'users',
      id: id as number,
      data: data as never,
      user,
      overrideAccess: false,
    }) as Promise<unknown>
  const stored = async (id: unknown) => payload.findByID({ collection: 'users', id: id as number })

  it('is not possible for users themselves, their name still is', async () => {
    await update(editor.id, { name: 'Erika Neu', email: 'boss@test.de' }, editor)
    expect(await stored(editor.id)).toMatchObject({ name: 'Erika Neu', email: 'vis-editor@test.de' })
  })

  it('is possible for admins', async () => {
    const permission = await payload.create({
      collection: 'permissions' as never,
      data: { name: 'editorial:admin', resource: 'editorial', action: 'admin' } as never,
    })
    const role = await payload.create({
      collection: 'roles' as never,
      data: { name: 'Administrator', permissions: [(permission as { id: number }).id] } as never,
    })
    const boss = await payload.create({
      collection: 'users',
      data: { email: 'vis-admin@test.de', password: 'local-password', roles: [(role as { id: number }).id] } as never,
    })
    await update(colleagueId, { email: 'karl-neu@test.de' }, await asUser(boss.id))
    expect(await stored(colleagueId)).toMatchObject({ email: 'karl-neu@test.de' })
  })
})
