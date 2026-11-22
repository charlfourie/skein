/**
 * Tags (format 8): standard labels for entities, such as "Treasure" or "Shopkeeper".
 * A tag is defined once (name, technical name, colour), and entities point at it
 * by id, so renaming a tag renames it everywhere. Games get the technical names.
 */
import type { Entity, Project, Tag } from './schema'

export function tagsOf(project: Project): Tag[] {
  return Object.values(project.tags ?? {}).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
}

/** The tags on an entity, in tag order (unknown ids skipped). */
export function entityTags(project: Project, entity: Entity): Tag[] {
  const ids = new Set(entity.tagIds ?? [])
  return tagsOf(project).filter((t) => ids.has(t.id))
}

/** The entities carrying a tag, by name. */
export function taggedEntities(project: Project, tagId: string): Entity[] {
  return Object.values(project.entities)
    .filter((e) => e.tagIds?.includes(tagId))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Colours offered for new tags, in turn. */
export const TAG_COLORS = ['#f59e0b', '#34d399', '#60a5fa', '#f472b6', '#a78bfa', '#f87171', '#2dd4bf', '#a3e635', '#94a3b8'] as const
