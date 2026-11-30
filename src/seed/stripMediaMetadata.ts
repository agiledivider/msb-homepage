import { open, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import type { Payload } from 'payload'
import sharp, { type Metadata } from 'sharp'

/**
 * S1.9: images uploaded before the Media collection stripped metadata still
 * carry it on disk (GPS position, camera model). This rewrites every such file,
 * original and sizes, without EXIF/XMP/IPTC, with the EXIF orientation applied
 * so the picture still looks the same.
 *
 * Runs on every start (prod seed). Idempotent: a clean file is only read, never
 * written, so a second run changes nothing.
 */

/** Formats sharp can re-encode in place. SVG, GIF and PDF are left alone. */
const REWRITABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/tiff', 'image/avif'])

type SizeFile = { filename?: string | null }
type MediaDoc = {
  id: number | string
  filename?: string | null
  mimeType?: string | null
  sizes?: Record<string, SizeFile | undefined> | null
}

const hasMetadata = (m: Metadata) => Boolean(m.exif || m.xmp || m.iptc)

/** Write via temp file + fsync + rename, so a crash never leaves half a photo. */
async function writeAtomic(file: string, data: Buffer) {
  const tmp = `${file}.strip-${process.pid}`
  const fh = await open(tmp, 'w')
  try {
    await fh.writeFile(data)
    await fh.sync()
  } finally {
    await fh.close()
  }
  try {
    await rename(tmp, file)
  } catch (err) {
    await rm(tmp, { force: true })
    throw err
  }
}

/** Strips one file if it carries metadata. Returns its new size, or null if untouched. */
async function stripFile(file: string): Promise<{ width: number; height: number; size: number } | null> {
  let input: Buffer
  try {
    input = await readFile(file)
  } catch {
    return null // file missing on this server (e.g. a DB copy without its media)
  }
  if (!hasMetadata(await sharp(input).metadata())) return null
  const { data, info } = await sharp(input).rotate().toBuffer({ resolveWithObject: true })
  await writeAtomic(file, data)
  return { width: info.width, height: info.height, size: info.size }
}

/** Returns how many files were cleaned. */
export async function stripMediaMetadata(payload: Payload): Promise<number> {
  const staticDir = payload.collections.media.config.upload.staticDir
  if (!staticDir) return 0
  const { docs } = (await payload.find({
    collection: 'media',
    where: { mimeType: { in: [...REWRITABLE] } },
    limit: 0,
    pagination: false,
    depth: 0,
  })) as unknown as { docs: MediaDoc[] }

  let cleaned = 0
  for (const doc of docs) {
    if (!doc.filename) continue
    const original = await stripFile(path.join(staticDir, doc.filename))
    if (original) {
      cleaned++
      // Applying the orientation can swap width and height; keep the record true.
      await payload.db.updateOne({
        collection: 'media',
        id: doc.id,
        data: { width: original.width, height: original.height, filesize: original.size },
      })
    }
    for (const size of Object.values(doc.sizes ?? {})) {
      if (size?.filename && (await stripFile(path.join(staticDir, size.filename)))) cleaned++
    }
  }
  if (cleaned) payload.logger.info(`media: stripped location/camera metadata from ${cleaned} file(s)`)
  return cleaned
}
