import { readFileSync } from 'fs'
import { withoutPictures } from './testing'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import {
  attachImages,
  clearPortrait,
  makePortrait,
  removeImage,
  renameMedia,
  reorderImages,
  setPortraitFocus,
  entityPortrait,
  speakerPortrait,
  templateShowsPortraits
} from './entityMedia'
import { base64ToBytes, createImageItem } from './media'
import { parseProject } from './parse'
import type { MediaItem, Project } from './schema'
import { serializeProject } from './serialize'

const PNG = base64ToBytes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')

const image = (id: string, salt: number, name = id): Promise<MediaItem> =>
  createImageItem({ id, name, type: 'image/png', width: 1, height: 1, bytes: new Uint8Array([...PNG, salt]) })

function coffee(): { project: Project; pip: string } {
  const r = parseProject(readFileSync('src/renderer/src/demos/coffee-order.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  withoutPictures(r.project)
  const pip = Object.values(r.project.entities).sort((a, b) => (a.id < b.id ? -1 : 1))[0].id
  return { project: r.project, pip }
}

describe('entity images', () => {
  it('sets a portrait and adds strip images, storing each image once', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1)
    const b = await image('b', 2)
    const aAgain = await image('a2', 1) // same bytes as a
    const next = produce(project, (d) => {
      expect(attachImages(d, pip, [a], 'portrait')).toEqual(['a'])
      expect(attachImages(d, pip, [b, aAgain, b], 'images')).toEqual(['b', 'a'])
    })
    expect(next.entities[pip].portraitId).toBe('a')
    expect(next.entities[pip].imageIds).toEqual(['b']) // the portrait isn't repeated on the strip
    expect(Object.keys(next.media ?? {}).sort()).toEqual(['a', 'b'])
  })

  it('a new portrait resets the focus; the same one keeps it', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1)
    const b = await image('b', 2)
    let p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      setPortraitFocus(d, pip, { x: 0.2, y: 0.8 })
    })
    expect(p.entities[pip].portraitFocus).toEqual({ x: 0.2, y: 0.8 })
    p = produce(p, (d) => void attachImages(d, pip, [a], 'portrait'))
    expect(p.entities[pip].portraitFocus).toEqual({ x: 0.2, y: 0.8 })
    p = produce(p, (d) => void attachImages(d, pip, [b], 'portrait'))
    expect(p.entities[pip].portraitFocus).toBeUndefined()
  })

  it('clamps the focus and stores the middle as nothing', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1)
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      setPortraitFocus(d, pip, { x: -3, y: 9 })
    })
    expect(p.entities[pip].portraitFocus).toEqual({ x: 0, y: 1 })
    const centred = produce(p, (d) => setPortraitFocus(d, pip, { x: 0.5, y: 0.5 }))
    expect(centred.entities[pip].portraitFocus).toBeUndefined()
  })

  it('removes, reorders and swaps into the portrait without losing library entries', async () => {
    const { project, pip } = coffee()
    const [a, b, c] = await Promise.all([image('a', 1), image('b', 2), image('c', 3)])
    let p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      attachImages(d, pip, [b, c], 'images')
    })
    p = produce(p, (d) => reorderImages(d, pip, ['c', 'x', 'b']))
    expect(p.entities[pip].imageIds).toEqual(['c', 'b'])
    p = produce(p, (d) => makePortrait(d, pip, 'b'))
    expect(p.entities[pip].portraitId).toBe('b')
    expect(p.entities[pip].imageIds).toEqual(['c', 'a'])
    p = produce(p, (d) => {
      removeImage(d, pip, 'c')
      removeImage(d, pip, 'a')
      clearPortrait(d, pip)
    })
    expect(p.entities[pip].portraitId).toBeUndefined()
    expect(p.entities[pip].imageIds).toBeUndefined()
    expect(Object.keys(p.media ?? {}).sort()).toEqual(['a', 'b', 'c'])
  })

  it('renames an image without touching its file', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1, 'pip.png')
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      renameMedia(d, 'a', '  Pip, smiling ')
      renameMedia(d, 'a', '   ')
    })
    expect(p.media?.a.name).toBe('Pip, smiling')
    expect(p.media?.a.file).toBe(a.file)
  })

  it('survives a save and reload', async () => {
    const { project, pip } = coffee()
    const [a, b] = await Promise.all([image('a', 1), image('b', 2)])
    const p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      attachImages(d, pip, [b], 'images')
      setPortraitFocus(d, pip, { x: 0.25, y: 0.75 })
      d.templates[d.entities[pip].templateId].portraits = false
    })
    const back = parseProject(serializeProject(p))
    if (!back.ok) throw new Error(back.error)
    expect(back.project.entities[pip]).toMatchObject({ portraitId: 'a', imageIds: ['b'], portraitFocus: { x: 0.25, y: 0.75 } })
    expect(back.project.templates[back.project.entities[pip].templateId].portraits).toBe(false)
  })
})

describe('templateShowsPortraits', () => {
  it('defaults to on for character icons, and the switch wins', () => {
    expect(templateShowsPortraits({ icon: 'user' })).toBe(true)
    expect(templateShowsPortraits({ icon: 'users' })).toBe(true)
    expect(templateShowsPortraits({ icon: 'gem' })).toBe(false)
    expect(templateShowsPortraits({ icon: 'user', portraits: false })).toBe(false)
    expect(templateShowsPortraits({ icon: 'map-pin', portraits: true })).toBe(true)
  })
})

describe('portraits for display', () => {
  it('entityPortrait always; speakerPortrait only when the template shows portraits', async () => {
    const { project, pip } = coffee()
    const a = await image('a', 1)
    let p = produce(project, (d) => {
      attachImages(d, pip, [a], 'portrait')
      setPortraitFocus(d, pip, { x: 0.1, y: 0.9 })
    })
    expect(entityPortrait(p, pip)).toEqual({ item: p.media!.a, focus: { x: 0.1, y: 0.9 } })
    expect(speakerPortrait(p, pip)?.item.id).toBe('a') // Character uses the user icon
    p = produce(p, (d) => void (d.templates[d.entities[pip].templateId].portraits = false))
    expect(speakerPortrait(p, pip)).toBeNull()
    expect(entityPortrait(p, pip)).not.toBeNull()
    expect(entityPortrait(p, 'nobody')).toBeNull()
    expect(speakerPortrait(p, null)).toBeNull()
  })
})
