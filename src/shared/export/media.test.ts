import { readFileSync } from 'fs'
import { withoutPictures } from '../testing'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { attachImages } from '../entityMedia'
import { base64ToBytes, createImageItem } from '../media'
import { parseProject } from '../parse'
import type { MediaItem, Project } from '../schema'
import { buildExport } from './build'
import { ExportFileSchema } from './exportSchema'
import { exportMedia } from './media'

const PNG = base64ToBytes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
const image = (id: string, salt: number, name: string): Promise<MediaItem> =>
  createImageItem({ id, name, type: 'image/png', width: 1, height: 1, bytes: new Uint8Array([...PNG, salt]) })

function coffee(): { project: Project; pip: string } {
  const r = parseProject(readFileSync('src/renderer/src/demos/coffee-order.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  withoutPictures(r.project)
  const pip = Object.values(r.project.entities).sort((a, b) => (a.id < b.id ? -1 : 1))[0].id
  return { project: r.project, pip }
}

describe('pictures in the game export', () => {
  it('names each entity’s portrait and images by path, without raising the version', async () => {
    const { project, pip } = coffee()
    const [a, b, unused] = await Promise.all([image('a', 1, 'Pip, smiling'), image('b', 2, 'Café sketch'), image('u', 3, 'Spare')])
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      attachImages(d, pip, [b], 'images')
      d.media!.u = unused
    })
    const before = buildExport(project).file
    const { file, problems } = buildExport(p)
    expect(file.version).toBe(before.version)
    const name = p.entities[pip].technicalName
    expect(file.entities[name]).toMatchObject({ portrait: a.file, images: [{ file: b.file, name: 'Café sketch' }] })
    expect(problems).toEqual(buildExport(project).problems)
    expect(ExportFileSchema.safeParse(file).success).toBe(true)

    // Include media: exactly the files the export names, in path order; nothing unused.
    const media = exportMedia(p)
    expect(Object.keys(media.files)).toEqual([a.file, b.file].sort())
    expect(media.files[a.file]).toBe(a.data)
    expect(media.missing).toEqual([])
  })

  it('still names a missing file, warns, and leaves it out of the media', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1, 'Pip')
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      delete d.media!.a.data
    })
    const { file, problems } = buildExport(p)
    expect(file.entities[p.entities[pip].technicalName].portrait).toBe(a.file)
    expect(problems.some((x) => x.level === 'warning' && x.message.includes(a.file))).toBe(true)
    expect(exportMedia(p)).toEqual({ files: {}, missing: [a.file] })
  })
})
