import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs'
import { withoutPictures } from '../shared/testing'
import { base64ToBytes, createImageItem, removeUnusedMedia } from '../shared/media'
import { tmpdir } from 'os'
import { join } from 'path'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { parseProject } from '../shared/parse'
import { parseProjectFiles } from '../shared/projectFiles'
import { serializeProject } from '../shared/serialize'
import { folderHash, folderIsUsable, readProjectFolder, writeProjectFolder } from './projectStorage'

const coffee = () => {
  const r = parseProject(readFileSync('src/renderer/src/demos/coffee-order.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  withoutPictures(r.project)
  return r.project
}

describe('project folders on disk', () => {
  it('writes a folder, reads it back, and only rewrites what changed', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'skein-')), 'Coffee.skein')
    expect(await folderIsUsable(dir)).toBe(true)
    const p = coffee()
    await writeProjectFolder(dir, p)
    expect(readdirSync(dir).sort()).toEqual(['flows', 'project.json'])
    const files = await readProjectFolder(dir)
    const back = parseProjectFiles(files)
    if (!back.ok) throw new Error(back.error)
    expect(serializeProject(back.project)).toBe(serializeProject(p))

    // Rename the flow: the old file goes, the new one appears, project.json is untouched.
    const before = folderHash(files)
    const q = produce(p, (d) => {
      Object.values(d.flows)[0].name = 'Second Order'
    })
    const mtime = readFileSync(join(dir, 'project.json'), 'utf8')
    await writeProjectFolder(dir, q)
    expect(readdirSync(join(dir, 'flows'))).toEqual([expect.stringMatching(/^second-order\.[0-9a-f]{6}\.json$/)])
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(mtime)
    expect(folderHash(await readProjectFolder(dir))).not.toBe(before)
    expect(await folderIsUsable(dir)).toBe(true)
  })

  it('writes images as real files in media/, reads them back, and leaves them alone afterwards', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'skein-')), 'Coffee.skein')
    const png = base64ToBytes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
    const item = await createImageItem({ id: 'm1', name: 'Pip', type: 'image/png', width: 1, height: 1, bytes: png })
    const p = produce(coffee(), (d) => {
      d.media = { m1: item }
      Object.values(d.entities)[0].portraitId = 'm1'
    })
    const { bytes } = await writeProjectFolder(dir, p)
    expect(readdirSync(dir).sort()).toEqual(['flows', 'media', 'project.json'])
    expect(readdirSync(join(dir, 'media'))).toEqual([item.file.slice('media/'.length)])
    expect(new Uint8Array(readFileSync(join(dir, item.file)))).toEqual(png)
    expect(bytes).toBeGreaterThan(png.length)
    expect(await folderIsUsable(dir)).toBe(true)

    const back = parseProjectFiles(await readProjectFolder(dir))
    if (!back.ok) throw new Error(back.error)
    expect(serializeProject(back.project)).toBe(serializeProject(p))

    // Removing the image from the project leaves its file for the Problems panel to report.
    const q = produce(p, (d) => {
      delete d.media
      for (const e of Object.values(d.entities)) delete e.portraitId
    })
    await writeProjectFolder(dir, q)
    expect(readdirSync(join(dir, 'media'))).toHaveLength(1)
    expect(Object.keys(await readProjectFolder(dir, { media: 'names' }))).toContain(item.file)
  })

  it('refuses to save into a folder that holds something else', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'skein-'))
    writeFileSync(join(dir, 'notes.txt'), 'mine')
    expect(await folderIsUsable(dir)).toBe(false)
  })

  it('deletes unused media files only when asked, on save', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'skein-')), 'Coffee.skein')
    const png = base64ToBytes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
    const item = await createImageItem({ id: 'm1', name: 'Spare', type: 'image/png', width: 1, height: 1, bytes: png })
    const withImage = produce(coffee(), (d) => void (d.media = { m1: item }))
    await writeProjectFolder(dir, withImage)
    expect(readdirSync(join(dir, 'media'))).toEqual([item.file.slice('media/'.length)])

    let prune: string[] = []
    const cleaned = produce(withImage, (d) => void (prune = removeUnusedMedia(d)))
    await writeProjectFolder(dir, cleaned) // not asked: the file stays
    expect(readdirSync(join(dir, 'media'))).toHaveLength(1)
    await writeProjectFolder(dir, cleaned, { pruneMedia: prune })
    expect(readdirSync(join(dir, 'media'))).toEqual([])
  })

  it('writes and reads translation files in translations/', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'skein-')), 'Coffee.skein')
    const p = produce(coffee(), (d) => {
      d.languages.targets = ['en-GB']
      d.translations = { 'en-GB': { entries: { 'Pip.name': { text: 'Pip', state: 'draft', source: '00000000' } } } }
    })
    await writeProjectFolder(dir, p)
    expect(readdirSync(join(dir, 'translations'))).toEqual(['en-GB.json'])
    const back = parseProjectFiles(await readProjectFolder(dir))
    if (!back.ok) throw new Error(back.error)
    expect(back.project.translations?.['en-GB'].entries['Pip.name'].text).toBe('Pip')
    await writeProjectFolder(dir, produce(p, (d) => void delete d.translations))
    expect(readdirSync(join(dir, 'translations'))).toEqual([])
  })
})
