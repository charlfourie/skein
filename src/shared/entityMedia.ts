/**
 * Portraits and images on entities (Phase 10, step 2): the changes the entity
 * sheet makes, as plain functions on a project (or an Immer draft of one).
 *
 * Images live once in the project's media library (`project.media`); an entity
 * only points at them. Taking an image off an entity never removes it from the
 * library: Skein never deletes media on its own, and unused images are listed
 * in Problems instead.
 */
import { findMediaByHash } from './media'
import type { Entity, MediaItem, Project, Template } from './schema'

/** Template icons that mean "a character": their portraits show on nodes unless switched off. */
const CHARACTER_ICONS = new Set(['user', 'users'])

/** Whether entities of this template show their portrait on dialogue nodes and in Play. */
export function templateShowsPortraits(template: Pick<Template, 'icon'> & { portraits?: boolean }): boolean {
  return template.portraits ?? CHARACTER_ICONS.has(template.icon)
}

export type ImageSlot = 'portrait' | 'images'

/**
 * Put images on an entity: the first as its portrait, or all of them on the end
 * of its image strip. Bytes already in the library are reused, so the same image
 * is stored once. Returns the media ids used, in order.
 */
export function attachImages(project: Project, entityId: string, items: readonly MediaItem[], slot: ImageSlot): string[] {
  const entity = project.entities[entityId]
  if (!entity || items.length === 0) return []
  project.media = project.media ?? {}
  const ids: string[] = []
  for (const item of slot === 'portrait' ? items.slice(0, 1) : items) {
    const existing = findMediaByHash(project, item.hash)
    if (!existing) project.media[item.id] = item
    const id = existing?.id ?? item.id
    if (!ids.includes(id)) ids.push(id)
  }
  if (slot === 'portrait') {
    if (entity.portraitId !== ids[0]) delete entity.portraitFocus // a new picture starts centred
    entity.portraitId = ids[0]
    if (entity.imageIds?.includes(ids[0])) setImageIds(entity, entity.imageIds.filter((id) => id !== ids[0]))
  } else {
    const current = entity.imageIds ?? []
    setImageIds(entity, [...current, ...ids.filter((id) => !current.includes(id) && id !== entity.portraitId)])
  }
  return ids
}

/** Take the portrait off an entity (the image stays in the library). */
export function clearPortrait(project: Project, entityId: string): void {
  const entity = project.entities[entityId]
  if (!entity) return
  delete entity.portraitId
  delete entity.portraitFocus
}

/** Where the portrait is centred when cropped, 0–1 across and down. The middle is stored as nothing. */
export function setPortraitFocus(project: Project, entityId: string, focus: { x: number; y: number }): void {
  const entity = project.entities[entityId]
  if (!entity?.portraitId) return
  const x = round(clamp01(focus.x))
  const y = round(clamp01(focus.y))
  if (x === 0.5 && y === 0.5) delete entity.portraitFocus
  else if (entity.portraitFocus?.x !== x || entity.portraitFocus?.y !== y) entity.portraitFocus = { x, y }
}

/** Take one image off an entity's strip. */
export function removeImage(project: Project, entityId: string, mediaId: string): void {
  const entity = project.entities[entityId]
  if (!entity?.imageIds?.includes(mediaId)) return
  setImageIds(entity, entity.imageIds.filter((id) => id !== mediaId))
}

/** Put the strip in this order. Ids not already on the strip are ignored; ones left out keep their place at the end. */
export function reorderImages(project: Project, entityId: string, orderedIds: readonly string[]): void {
  const entity = project.entities[entityId]
  if (!entity?.imageIds) return
  const current = entity.imageIds
  const next = [...new Set(orderedIds.filter((id) => current.includes(id)))]
  for (const id of current) if (!next.includes(id)) next.push(id)
  if (next.some((id, i) => id !== current[i])) entity.imageIds = next
}

/** Swap an image from the strip into the portrait slot; the old portrait takes its place on the strip. */
export function makePortrait(project: Project, entityId: string, mediaId: string): void {
  const entity = project.entities[entityId]
  if (!entity || !project.media?.[mediaId] || entity.portraitId === mediaId) return
  const strip = [...(entity.imageIds ?? [])]
  const at = strip.indexOf(mediaId)
  if (at >= 0) {
    if (entity.portraitId) strip[at] = entity.portraitId
    else strip.splice(at, 1)
  } else if (entity.portraitId) strip.unshift(entity.portraitId)
  entity.portraitId = mediaId
  delete entity.portraitFocus
  setImageIds(entity, strip)
}

/** Rename an image (its caption). The file keeps its name: it's named after the content. */
export function renameMedia(project: Project, mediaId: string, name: string): void {
  const item = project.media?.[mediaId]
  const next = name.trim()
  if (item && next && item.name !== next) item.name = next
}

function setImageIds(entity: Entity, ids: string[]): void {
  if (ids.length) entity.imageIds = ids
  else delete entity.imageIds
}

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5)
const round = (n: number): number => Math.round(n * 1000) / 1000

export interface Portrait {
  item: MediaItem
  /** Where it's centred when cropped (the middle when the entity hasn't chosen). */
  focus: { x: number; y: number }
}

/** An entity's portrait, wherever the entity itself is shown (its sheet, the explorer). */
export function entityPortrait(project: Pick<Project, 'media' | 'entities'>, entityId: string | null | undefined): Portrait | null {
  const entity = entityId ? project.entities[entityId] : undefined
  const item = entity?.portraitId ? project.media?.[entity.portraitId] : undefined
  if (!entity || !item) return null
  return { item, focus: entity.portraitFocus ?? { x: 0.5, y: 0.5 } }
}

/** A speaker's portrait on lines (nodes, Play, the script), unless their template has portraits switched off. */
export function speakerPortrait(project: Pick<Project, 'media' | 'entities' | 'templates'>, entityId: string | null | undefined): Portrait | null {
  const entity = entityId ? project.entities[entityId] : undefined
  const template = entity ? project.templates[entity.templateId] : undefined
  if (!template || !templateShowsPortraits(template)) return null
  return entityPortrait(project, entityId)
}
