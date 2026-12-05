import { readFileSync } from 'fs'
import { withoutPictures } from './testing'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import {
  base64Size,
  base64ToBytes,
  bytesToBase64,
  createImageItem,
  entityMediaIds,
  findMediaByHash,
  hashBytes,
  mediaFileName
} from './media'
import { parseProject, parseRaw } from './parse'
import { parseProjectFiles, planWrite, splitProject } from './projectFiles'
import type { MediaItem, Project } from './schema'
import { SCHEMA_VERSION } from './schema'
import { serializeProject } from './serialize'

/** A 1×1 PNG. */
const PNG = base64ToBytes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
/** Different bytes, so a different file. */
const OTHER = new Uint8Array([...PNG, 0])

const coffee = (): Project => {
  const r = parseProject(readFileSync('src/renderer/src/demos/coffee-order.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  withoutPictures(r.project)
  return r.project
}

/** The Coffee Order demo with a portrait on its first entity and one more image. */
async function withImages(): Promise<{ project: Project; portrait: MediaItem; sketch: MediaItem }> {
  const portrait = await createImageItem({ id: 'm-portrait', name: 'Pip, smiling.png', type: 'image/png', width: 1, height: 1, bytes: PNG })
  const sketch = await createImageItem({ id: 'm-sketch', name: 'Café sketch', type: 'image/png', width: 1, height: 1, bytes: OTHER })
  const project = produce(coffee(), (d) => {
    d.media = { [portrait.id]: portrait, [sketch.id]: sketch }
    const entity = Object.values(d.entities).sort((a, b) => (a.id < b.id ? -1 : 1))[0]
    entity.portraitId = portrait.id
    entity.portraitFocus = { x: 0.5, y: 0.25 }
    entity.imageIds = [sketch.id]
  })
  return { project, portrait, sketch }
}

describe('media', () => {
  it('names files after the image, plus the start of its hash', () => {
    expect(mediaFileName('Pip, smiling.png', '3F9A2C71ffff', 'image/png')).toBe('media/pip-smiling.3f9a2c71.png')
    expect(mediaFileName('Café', 'abc', 'image/jpeg')).toBe('media/cafe.abc.jpg')
    expect(mediaFileName('???', '00ff', 'image/webp')).toBe('media/image.00ff.webp')
  })

  it('carries bytes as base64 and hashes them with sha-256', async () => {
    expect(base64ToBytes(bytesToBase64(OTHER))).toEqual(OTHER)
    expect(base64Size(bytesToBase64(PNG))).toBe(PNG.length)
    expect(base64Size(bytesToBase64(OTHER))).toBe(OTHER.length)
    expect(await hashBytes(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    // Large images go through in chunks.
    const big = new Uint8Array(200_000).map((_, i) => i % 251)
    expect(base64ToBytes(bytesToBase64(big))).toEqual(big)
  })

  it('creates an image entry, finds it again by hash, and refuses SVG', async () => {
    const item = await createImageItem({ id: 'm1', name: 'Pip', type: 'image/png', width: 1.4, height: 1, bytes: PNG })
    expect(item).toMatchObject({ kind: 'image', type: 'image/png', width: 1, height: 1, file: `media/pip.${item.hash.slice(0, 8)}.png` })
    expect(findMediaByHash({ media: { m1: item } }, item.hash)).toBe(item)
    expect(findMediaByHash({}, item.hash)).toBeUndefined()
    await expect(createImageItem({ id: 'm2', name: 'x', type: 'image/svg+xml', width: 1, height: 1, bytes: PNG })).rejects.toThrow(/PNG, JPEG, WebP or GIF/)
    expect(entityMediaIds({ portraitId: 'a', imageIds: ['b', 'c'] })).toEqual(['a', 'b', 'c'])
  })

  it('opens a format 8 project unchanged, as format 9', () => {
    const p = coffee()
    const r = parseRaw({ ...JSON.parse(serializeProject(p)), schemaVersion: 8 })
    if (!r.ok) throw new Error(r.error)
    expect(r.project.schemaVersion).toBe(SCHEMA_VERSION)
    expect(SCHEMA_VERSION).toBe(9)
    expect(r.project.media).toBeUndefined()
    expect(r.upgraded?.from).toBe(8)
    expect(serializeProject(r.project)).toBe(serializeProject(p))
  })

  it('keeps the bytes inside a single .skein.json', async () => {
    const { project, portrait } = await withImages()
    const text = serializeProject(project)
    expect(JSON.parse(text).media['m-portrait'].data).toBe(portrait.data)
    const back = parseProject(text)
    if (!back.ok) throw new Error(back.error)
    expect(back.repairs).toEqual([])
    expect(serializeProject(back.project)).toBe(text)
  })

  it('writes each image to media/ in a folder, keeps project.json free of bytes, and loads back identically', async () => {
    const { project, portrait, sketch } = await withImages()
    const files = splitProject(project)
    expect(files[portrait.file]).toBe(portrait.data)
    expect(files[sketch.file]).toBe(sketch.data)
    expect(Object.keys(files).filter((k) => k.startsWith('media/')).sort()).toEqual([sketch.file, portrait.file].sort())
    const head = JSON.parse(files['project.json'])
    expect(head.media['m-portrait'].data).toBeUndefined()
    expect(head.media['m-portrait'].file).toBe(portrait.file)

    const back = parseProjectFiles(files)
    if (!back.ok) throw new Error(back.error)
    expect(back.repairs).toEqual([])
    // Folder → single file → folder: nothing lost either way.
    expect(serializeProject(back.project)).toBe(serializeProject(project))
    expect(splitProject(back.project)).toEqual(files)
  })

  it('never rewrites an image that is already on disk, and never deletes one', async () => {
    const { project, portrait, sketch } = await withImages()
    const files = splitProject(project)
    // The storage code only lists media names, with empty contents.
    const onDisk = { ...files, [portrait.file]: '', [sketch.file]: '', 'media/left-over.0000.png': '' }
    expect(planWrite(files, onDisk)).toEqual({ write: {}, remove: [] })

    const noSketch = produce(project, (d) => {
      delete d.media!['m-sketch']
      for (const e of Object.values(d.entities)) delete e.imageIds
    })
    expect(planWrite(splitProject(noSketch), onDisk).remove).toEqual([])
    // Into an empty folder, every image is written.
    const fresh = Object.keys(planWrite(files, { 'project.json': '' }).write)
    expect(fresh.filter((k) => k.startsWith('media/')).sort()).toEqual([portrait.file, sketch.file].sort())
  })

  it('opens a folder whose image file is missing, keeping the entry without its bytes', async () => {
    const { project, portrait } = await withImages()
    const files = splitProject(project)
    delete files[portrait.file]
    const back = parseProjectFiles(files)
    if (!back.ok) throw new Error(back.error)
    expect(back.project.media!['m-portrait'].data).toBeUndefined()
    expect(back.project.media!['m-portrait'].file).toBe(portrait.file)
    expect(Object.values(back.project.entities).some((e) => e.portraitId === 'm-portrait')).toBe(true)
    // Saving again doesn't invent a file for it.
    expect(splitProject(back.project)[portrait.file]).toBeUndefined()
  })

  it('repairs broken references and unsafe file names', async () => {
    const { project, portrait } = await withImages()
    const raw = JSON.parse(serializeProject(project))
    raw.media['m-portrait'].id = 'wrong'
    raw.media['m-sketch'].file = '../../outside.png'
    const entity = Object.values(raw.entities as Record<string, Record<string, unknown>>).find((e) => e.portraitId)!
    entity.imageIds = ['m-sketch', 'gone', 'm-sketch']
    const other = Object.values(raw.entities as Record<string, Record<string, unknown>>).find((e) => !e.portraitId)!
    other.portraitId = 'gone'
    other.portraitFocus = { x: 0, y: 0 }

    const r = parseRaw(raw)
    if (!r.ok) throw new Error(r.error)
    expect(r.repairs).toEqual([
      expect.stringContaining('mismatched id'),
      expect.stringMatching(/Image "Café sketch": .*now media\/cafe-sketch\.[0-9a-f]{8}\.png/),
      expect.stringMatching(/removed images/),
      expect.stringMatching(/removed a portrait/)
    ])
    expect(r.project.media!['m-portrait'].id).toBe('m-portrait')
    const fixed = Object.values(r.project.entities).find((e) => e.portraitId === portrait.id)!
    expect(fixed.imageIds).toEqual(['m-sketch'])
    const cleared = r.project.entities[other.id as string]
    expect(cleared.portraitId).toBeUndefined()
    expect(cleared.portraitFocus).toBeUndefined()
  })

  it('rejects an entry that is not a proper image entry', async () => {
    const { project } = await withImages()
    const raw = JSON.parse(serializeProject(project))
    raw.media['m-portrait'].hash = 'nope'
    const r = parseRaw(raw)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/media\.m-portrait\.hash: should be a sha-256 hash/)
  })
})
