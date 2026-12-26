/** Which backup `pnpm migrate:check` picks. The files are no real backups, so the script stops right after it has chosen one. */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, renameSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const OLD = 'msb-backup-20261122T1552Z-aaaa.tar.gz.enc'
const NEW = 'msb-backup-20261226T0037Z-bbbb.tar.gz.enc'

const aDownloads = (...files: string[]) => {
  const home = mkdtempSync(path.join(tmpdir(), 'migrate-check-'))
  const dir = path.join(home, 'Downloads')
  mkdirSync(dir)
  for (const f of files) writeFileSync(path.join(dir, f), 'no backup')
  return { home, dir }
}

function check(home: string, env: Record<string, string> = {}) {
  const child = spawn('scripts/migrate-check.sh', {
    cwd: path.resolve(import.meta.dirname, '../..'),
    env: { ...process.env, HOME: home, BACKUP_PASSPHRASE: 'test', MIGRATE_CHECK_DB: '', ...env },
  })
  let output = ''
  const waiting = new Promise<void>((resolve) => {
    const read = (d: Buffer) => {
      output += d
      if (output.includes('Waiting for the download')) resolve()
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
  })
  const done = new Promise<string>((resolve) => child.on('close', () => resolve(output)))
  return { waiting, done }
}

describe('migrate:check without a file', () => {
  it('takes the backup made last, whatever the file dates say', async () => {
    const { home, dir } = aDownloads(OLD, NEW)
    utimesSync(path.join(dir, NEW), new Date(0), new Date(0))
    expect(await check(home).done).toContain(`Decrypting ${NEW}`)
  })

  it.each(['.crdownload', '.download', '.part'])('waits for a running download (%s)', async (ending) => {
    const { home, dir } = aDownloads(OLD, NEW + ending)
    const { waiting, done } = check(home)
    await waiting
    renameSync(path.join(dir, NEW + ending), path.join(dir, NEW))
    expect(await done).toContain(`Decrypting ${NEW}`)
  })

  it('gives up on a download that never ends instead of taking an old backup', async () => {
    const { home } = aDownloads(OLD, `${NEW}.crdownload`)
    const output = await check(home, { DOWNLOAD_WAIT_S: '1' }).done
    expect(output).toContain("doesn't finish")
    expect(output).not.toContain('Decrypting')
  })
})
