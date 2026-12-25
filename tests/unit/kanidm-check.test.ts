/** The nightly check with Kanidm (S2.15): when it is due, what it changes, what admins read. */
import { describe, expect, it } from 'vitest'
import { kanidmCheckConfig } from '@/plugins/kanidmCheck/directory'
import { type Account, planChanges } from '@/plugins/kanidmCheck/plan'
import { CheckFailed, checkNotice, FAILURE_REASONS, isDue } from '@/plugins/kanidmCheck/status'

const at = (iso: string) => new Date(iso)

describe('the check is due once a night, after 03:00 in Berlin', () => {
  it.each([
    ['never ran', null, '2026-12-25T12:00:00Z', true],
    ['ran at 03:10 today', '2026-12-25T02:10:00Z', '2026-12-25T22:00:00Z', false],
    ['ran yesterday, before 03:00', '2026-12-24T02:10:00Z', '2026-12-25T01:59:59Z', false],
    ['ran yesterday, at 03:00 sharp', '2026-12-24T02:10:00Z', '2026-12-25T02:00:00Z', true],
    ['the server was off for days', '2026-12-20T02:10:00Z', '2026-12-25T01:00:00Z', true],
    ['first of the month', '2026-12-31T02:10:00Z', '2027-01-01T01:30:00Z', false],
    ['summer time: 03:00 is 01:00 UTC', '2026-07-01T01:10:00Z', '2026-07-02T01:00:00Z', true],
    ['summer time: a minute early', '2026-07-01T01:10:00Z', '2026-07-02T00:59:00Z', false],
    // 2027-03-28: 02:00 CET jumps to 03:00 CEST (01:00 UTC)
    ['clocks go forward: before', '2027-03-27T02:10:00Z', '2027-03-28T00:59:00Z', false],
    ['clocks go forward: at', '2027-03-27T02:10:00Z', '2027-03-28T01:00:00Z', true],
    // 2027-10-31: 03:00 CEST falls back to 02:00 CET, so 03:00 comes at 02:00 UTC
    ['clocks go back: before', '2027-10-30T01:10:00Z', '2027-10-31T01:59:00Z', false],
    ['clocks go back: at', '2027-10-30T01:10:00Z', '2027-10-31T02:00:00Z', true],
  ])('%s', (_name, lastOkAt, now, due) => {
    expect(isDue(lastOkAt, at(now))).toBe(due)
  })
})

describe('the plan', () => {
  let nextId = 1
  const anAccount = (over: Partial<Account> = {}): Account => {
    const id = nextId++
    return { id, sub: `uuid-${id}`, roles: ['Redakteur'], isAdmin: false, hasPassword: false, ended: false, ...over }
  }
  const members = (...list: [Account, string[]][]) => new Map(list.map(([a, roles]) => [a.sub, roles]))

  it('changes nothing when the CMS already matches, whatever the order of the roles', () => {
    const a = anAccount({ roles: ['Administrator', 'Redakteur'], isAdmin: true })
    expect(planChanges([a], members([a, ['Redakteur', 'Administrator']]))).toEqual([])
  })

  it('gives a changed group its role', () => {
    const [up, down] = [anAccount(), anAccount({ roles: ['Redakteur', 'Administrator'], isAdmin: true })]
    expect(planChanges([up, down], members([up, ['Redakteur', 'Reviewer']], [down, ['Redakteur']]))).toEqual([
      { id: up.id, end: false, roles: ['Redakteur', 'Reviewer'] },
      { id: down.id, end: false, roles: ['Redakteur'] },
    ])
  })

  it('ends access and empties the roles of someone in no CMS group', () => {
    const [stays, gone] = [anAccount(), anAccount()]
    expect(planChanges([stays, gone], members([stays, ['Redakteur']]))).toEqual([{ id: gone.id, end: true, roles: [] }])
  })

  it('ends access even for an account that had no roles', () => {
    const [stays, gone] = [anAccount(), anAccount({ roles: [] })]
    expect(planChanges([stays, gone], members([stays, ['Redakteur']]))).toHaveLength(1)
  })

  it('leaves an ended account alone, also when the person is back in a group', () => {
    const a = anAccount({ ended: true, roles: [] })
    expect(planChanges([a], members([a, ['Redakteur']]))).toEqual([])
    expect(planChanges([a], new Map())).toEqual([])
  })

  it('matches the uuid whatever its case', () => {
    const a = anAccount({ sub: 'ABCDEF' })
    expect(planChanges([a], new Map([['abcdef', ['Redakteur']]]))).toEqual([])
  })

  it('never takes the admin role from an admin with a password, only their Kanidm access', () => {
    const [other, gone, demoted] = [
      anAccount(),
      anAccount({ roles: ['Administrator'], isAdmin: true, hasPassword: true }),
      anAccount({ roles: ['Administrator'], isAdmin: true, hasPassword: true }),
    ]
    expect(planChanges([other, gone, demoted], members([other, ['Redakteur']], [demoted, ['Redakteur']]))).toEqual([
      { id: gone.id, end: true },
      { id: demoted.id, end: true },
    ])
  })

  describe('refuses to lock out most people at once', () => {
    const team = (staying: number, leaving: number) => {
      const stay = Array.from({ length: staying }, () => anAccount())
      const leave = Array.from({ length: leaving }, () => anAccount())
      return () =>
        planChanges([...stay, ...leave], members(...stay.map((a): [Account, string[]] => [a, ['Redakteur']])))
    }
    it.each([
      [0, 2, 'ok'], // fewer than 3
      [3, 3, 'ok'], // exactly half
      [2, 3, 'too-many'],
      [0, 3, 'too-many'],
      [20, 5, 'ok'],
    ])('%i stay, %i leave: %s', (staying, leaving, outcome) => {
      const plan = team(staying, leaving)
      if (outcome === 'ok') expect(plan()).toHaveLength(leaving)
      else expect(plan).toThrow(new CheckFailed('too-many', `${leaving} von ${staying + leaving}`))
    })

    it('counts only accounts that still have access', () => {
      const old = Array.from({ length: 10 }, () => anAccount({ ended: true }))
      const now = Array.from({ length: 3 }, () => anAccount())
      expect(() => planChanges([...old, ...now], new Map())).toThrow('too-many')
    })
  })
})

describe('the settings', () => {
  const env = { KANIDM_ISSUER: 'https://idm.test.invalid/', KANIDM_CLIENT_ID: 'payload', KANIDM_CHECK_TOKEN: ' t ' }
  it('are complete or the check is off', () => {
    expect(kanidmCheckConfig(env)).toEqual({ issuer: 'https://idm.test.invalid', clientId: 'payload', token: 't' })
    for (const name of Object.keys(env)) expect(kanidmCheckConfig({ ...env, [name]: '' })).toBeNull()
  })
})

describe('the notice for admins', () => {
  const on = { kanidm: true, configured: true }
  const now = at('2026-12-25T09:00:00Z')
  const text = (n: ReturnType<typeof checkNotice>) => [n?.title, ...(n?.lines ?? [])].join('\n')

  it('says nothing when all is well, or when Kanidm is not used', () => {
    expect(checkNotice(on, { lastOkAt: '2026-12-25T02:10:00Z' }, now)).toBeNull()
    expect(checkNotice({ kanidm: false, configured: false }, {}, now)).toBeNull()
  })

  it('says when the check is not set up', () => {
    expect(text(checkNotice({ kanidm: true, configured: false }, {}, now))).toContain('nicht eingerichtet')
  })

  it('says what failed, since when, when it last worked and what to do', () => {
    const notice = text(
      checkNotice(
        on,
        { lastOkAt: '2026-12-23T02:10:00Z', failingSince: '2026-12-24T02:10:00Z', failure: 'token-refused' },
        now,
      ),
    )
    expect(notice).toContain('fehlgeschlagen')
    expect(notice).toContain('Seit 24.12.2026, 03:10 Uhr')
    expect(notice).toContain('Zuletzt geklappt: 23.12.2026, 03:10 Uhr')
    expect(notice).toContain('KANIDM_CHECK_TOKEN')
  })

  it('has a text for every reason', () => {
    for (const failure of FAILURE_REASONS) {
      const notice = checkNotice(on, { failure, failureDetail: 'DETAIL', failingSince: now.toISOString() }, now)
      expect(notice?.lines.every((l) => l.length > 20 && !l.includes('undefined'))).toBe(true)
    }
  })

  it('says when no run happened hours after 03:00, but not before the first tries', () => {
    const lastOkAt = '2026-12-24T02:10:00Z'
    expect(checkNotice(on, { lastOkAt }, at('2026-12-25T04:30:00Z'))).toBeNull()
    expect(text(checkNotice(on, { lastOkAt }, at('2026-12-25T05:30:00Z')))).toContain('überfällig')
    expect(text(checkNotice(on, {}, now))).toContain('noch nie geklappt')
  })
})
