import { readFileSync } from 'fs'
import { withoutPictures } from './testing'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { attachImages } from './entityMedia'
import { base64ToBytes, bytesToBase64, createImageItem, LARGE_IMAGE_BYTES, removeUnusedMedia, unusedMedia } from './media'
import { parseProject } from './parse'
import { collectProblems, IMAGES_GROUP } from './problems'
import { planWrite, splitProject } from './projectFiles'
import type { MediaItem, Project } from './schema'
import { validateProject } from './validate'

const PNG = base64ToBytes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
const image = (id: string, salt: number): Promise<MediaItem> =>
  createImageItem({ id, name: `Image ${id}`, type: 'image/png', width: 1, height: 1, bytes: new Uint8Array([...PNG, salt]) })

function coffee(): { project: Project; pip: string } {
  const r = parseProject(readFileSync('src/renderer/src/demos/coffee-order.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  withoutPictures(r.project)
  const pip = Object.values(r.project.entities).sort((a, b) => (a.id < b.id ? -1 : 1))[0].id
  return { project: r.project, pip }
}

const imageProblems = (p: Project, layout?: 'folder' | 'file') => collectProblems(p, { layout }).filter((x) => x.group === IMAGES_GROUP)

describe('image problems', () => {
  it('lists images nothing uses as notes, and removes them on request', async () => {
    const { project, pip } = coffee()
    const [a, b, c] = await Promise.all([image('a', 1), image('b', 2), image('c', 3)])
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      d.media!.b = b
      d.media!.c = c
    })
    expect(unusedMedia(p).map((m) => m.id)).toEqual(['b', 'c'])
    expect(imageProblems(p)).toMatchObject([
      { level: 'info', place: { kind: 'media', mediaId: 'b' }, message: 'Not used by any entity.' },
      { level: 'info', place: { kind: 'media', mediaId: 'c' } }
    ])
    let files: string[] = []
    const cleaned = produce(p, (d) => void (files = removeUnusedMedia(d)))
    expect(files).toEqual([b.file, c.file].sort())
    expect(Object.keys(cleaned.media ?? {})).toEqual(['a'])
    expect(imageProblems(cleaned)).toEqual([])
  })

  it("doesn't delete a file another entry still uses", async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1)
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      d.media!.copy = { ...a, id: 'copy' } // same file, different entry (e.g. after a merge)
    })
    let files: string[] = ['x']
    produce(p, (d) => void (files = removeUnusedMedia(d)))
    expect(files).toEqual([])
  })

  it('warns about a missing file on the entity that uses it', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1)
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      delete d.media!.a.data
    })
    expect(validateProject(p).get(pip)).toContainEqual({ level: 'warning', message: `Its portrait is missing its file (${a.file}). Was it left out of a commit?` })
  })

  it('warns about large images: each one in a folder, the total in a single file', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1)
    const big = bytesToBase64(new Uint8Array(LARGE_IMAGE_BYTES + 10))
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      d.media!.a.data = big
    })
    expect(imageProblems(p, 'folder')).toMatchObject([{ level: 'warning', place: { kind: 'entity', entityId: pip }, label: a.name }])
    expect(imageProblems(p, 'file')).toEqual([]) // 2 MB inside one file is under its 5 MB limit
    const huge = produce(p, (d) => {
      for (let i = 0; i < 3; i++) d.media![`x${i}`] = { ...d.media!.a, id: `x${i}` }
      d.entities[pip].imageIds = ['x0', 'x1', 'x2']
    })
    expect(imageProblems(huge, 'file')).toMatchObject([{ level: 'warning', place: { kind: 'project' } }])
  })
})

describe('planWrite and media', () => {
  it('only deletes media files it was asked to, and only unused ones', async () => {
    const { project, pip } = coffee()
    const [a, b] = await Promise.all([image('a', 1), image('b', 2)])
    const p = produce(project, (d) => void attachImages(d, pip, [a], 'portrait'))
    const next = splitProject(p)
    const onDisk = { ...next, [b.file]: '', 'media/someone-elses.12345678.png': '' }
    expect(planWrite(next, onDisk).remove).toEqual([])
    expect(planWrite(next, onDisk, [b.file, a.file, 'media/not-there.png', '../evil']).remove).toEqual([b.file])
  })
})
