/**
 * S1.9 (Tier B, Payload Local API on a throwaway SQLite DB): a phone photo with
 * GPS position and camera model is stored without them, original and every
 * size, still the right way up; photos already on disk get cleaned once.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Media } from '@/payload-types'
import { stripMediaMetadata } from '@/seed/stripMediaMetadata'

let payload: Payload
let staticDir: string

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  staticDir = String(payload.collections.media.config.upload.staticDir)
})

/** A landscape 1600×800 JPEG, tagged "rotate 90°" like a phone held upright, with GPS + model. */
const phonePhoto = () =>
  sharp({ create: { width: 1600, height: 800, channels: 3, background: '#c33' } })
    .jpeg()
    .withExif({
      IFD0: { Make: 'Apple', Model: 'iPhone 15' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '50/1 44/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '7/1 6/1 0/1' },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer()

let n = 0
const upload = async () => {
  const data = await phonePhoto()
  const name = `phone-${++n}-${Date.now()}.jpg`
  return (await payload.create({
    collection: 'media',
    data: { alt: `Handyfoto ${n}` },
    file: { data, mimetype: 'image/jpeg', name, size: data.length },
  })) as Media
}

const filesOf = (doc: Media) =>
  [doc.filename, ...Object.values(doc.sizes ?? {}).map((s) => s?.filename)]
    .filter((f): f is string => Boolean(f))
    .map((f) => path.join(staticDir, f))

const metaOf = async (file: string) => sharp(await readFile(file)).metadata()

describe('photo metadata (S1.9)', () => {
  it('the test photo really carries GPS and camera data', async () => {
    const m = await sharp(await phonePhoto()).metadata()
    expect(m.exif?.toString('latin1')).toContain('iPhone 15')
    expect(m.orientation).toBe(6)
  })

  it('serves an uploaded photo without EXIF/XMP/IPTC, original and every size, upright', async () => {
    const doc = await upload()
    const files = filesOf(doc)
    expect(files).toHaveLength(4) // original + thumbnail/card/hero

    for (const file of files) {
      const m = await metaOf(file)
      expect({ file, exif: m.exif, xmp: m.xmp, iptc: m.iptc }).toEqual({
        file,
        exif: undefined,
        xmp: undefined,
        iptc: undefined,
      })
      expect(m.orientation ?? 1).toBe(1)
      expect(m.height).toBeGreaterThan(m.width) // the 90° turn was applied, not dropped
    }
    expect({ width: doc.width, height: doc.height }).toEqual({ width: 800, height: 1600 })
  })

  it('also cleans a file in the media folder that no record points to', async () => {
    const orphan = path.join(staticDir, `orphan-${Date.now()}.jpg`)
    await mkdir(staticDir, { recursive: true }) // this test may run before any upload
    await writeFile(orphan, await phonePhoto())

    await stripMediaMetadata(payload)
    expect((await metaOf(orphan)).exif).toBeUndefined()
  })

  it('cleans photos already on disk once, and a second run writes nothing', async () => {
    const doc = await upload()
    // Simulate a pre-S1.9 upload: the original on disk still has everything.
    const dirty = path.join(staticDir, String(doc.filename))
    await writeFile(dirty, await phonePhoto())
    await payload.db.updateOne({ collection: 'media', id: doc.id, data: { width: 1600, height: 800 } })

    expect(await stripMediaMetadata(payload)).toBeGreaterThanOrEqual(1)
    const m = await metaOf(dirty)
    expect(m.exif).toBeUndefined()
    expect(m.orientation ?? 1).toBe(1)
    const after = (await payload.findByID({ collection: 'media', id: doc.id, depth: 0 })) as Media
    expect({ width: after.width, height: after.height }).toEqual({ width: 800, height: 1600 })

    const before = await readFile(dirty)
    expect(await stripMediaMetadata(payload)).toBe(0)
    expect((await readFile(dirty)).equals(before)).toBe(true)
  })
})
