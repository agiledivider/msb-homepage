import { open, readdir, readFile, rename, rm } from 'node:fs/promises'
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

type MediaDoc = {
  id: number | string
  filename?: string | null
  mimeType?: string | null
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
  try {
    // Header only: a clean file (the usual case at every start) is never read in full.
    if (!hasMetadata(await sharp(file).metadata())) return null
  } catch {
    return null // missing or not an image sharp can read
  }
  const input = await readFile(file)
  const { data, info } = await sharp(input).rotate().toBuffer({ resolveWithObject: true })
  await writeAtomic(file, data)
  return { width: info.width, height: info.height, size: info.size }
}

/** Image files sharp re-encodes in place. SVG, GIF and PDF are left alone. */
const REWRITABLE_FILE = /\.(jpe?g|png|webp|tiff?|avif)$/i

/**
 * Sweeps every image file in the media folder, not only the ones a media record
 * points to: files left behind by deleted or re-seeded records carry metadata
 * too (61 such files on staging, 2026-11-30). Returns how many were cleaned.
 */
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
  const recordOf = new Map(docs.flatMap((d) => (d.filename ? [[d.filename, d.id] as const] : [])))

  let files: string[]
  try {
    files = (await readdir(staticDir)).filter((f) => REWRITABLE_FILE.test(f))
  } catch {
    return 0 // no media folder yet
  }

  let cleaned = 0
  for (const file of files) {
    const result = await stripFile(path.join(staticDir, file))
    if (!result) continue
    cleaned++
    const id = recordOf.get(file)
    // Applying the orientation can swap width and height; keep the record true.
    if (id !== undefined) {
      await payload.db.updateOne({
        collection: 'media',
        id,
        data: { width: result.width, height: result.height, filesize: result.size },
      })
    }
  }
  if (cleaned) payload.logger.info(`media: stripped location/camera metadata from ${cleaned} file(s)`)
  return cleaned
}
