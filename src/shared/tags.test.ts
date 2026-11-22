import { describe, expect, it } from 'vitest'
import { buildExport } from './export/build'
import { createEmptyProject, createEntity, createTemplate } from './factory'
import { parseRaw } from './parse'
import type { Project } from './schema'
import { searchProject } from './search'
import { serializeProject } from './serialize'
import { entityTags, taggedEntities } from './tags'
import { validateProject } from './validate'

function project(): Project {
  const p = createEmptyProject('Tags')
  const item = createTemplate('t1', 'Item', 'Item', null, 0, '#fff', 'box')
  p.templates[item.id] = item
  for (const [id, name, order] of [['e1', 'Gold Ring', 0], ['e2', 'Old Boot', 1]] as const) p.entities[id] = createEntity(id, name, name.replace(' ', ''), item.id, null, order)
  p.tags = {
    tr: { id: 'tr', name: 'Treasure', technicalName: 'Treasure', color: '#f59e0b', description: 'Worth stealing', order: 0 },
    jk: { id: 'jk', name: 'Junk', technicalName: 'Junk', color: '#94a3b8', description: '', order: 1 }
  }
  p.entities.e1.tagIds = ['tr']
  p.entities.e2.tagIds = ['jk']
  return p
}

const load = (p: Project) => {
  const r = parseRaw(JSON.parse(serializeProject(p)))
  if (!r.ok) throw new Error(r.error)
  return r
}

describe('tags', () => {
  it('round-trip through the file, and list both ways', () => {
    const { project: p } = load(project())
    expect(entityTags(p, p.entities.e1).map((t) => t.name)).toEqual(['Treasure'])
    expect(taggedEntities(p, 'jk').map((e) => e.name)).toEqual(['Old Boot'])
  })

  it('drop tags an entity points at that no longer exist', () => {
    const p = project()
    p.entities.e1.tagIds = ['tr', 'gone', 'tr']
    const { project: q, repairs } = load(p)
    expect(q.entities.e1.tagIds).toEqual(['tr'])
    expect(repairs.some((r) => /Gold Ring/.test(r))).toBe(true)
  })

  it('export by technical name, without raising the export version', () => {
    const p = project()
    const { file } = buildExport(p)
    expect(file.entities.GoldRing.tags).toEqual(['Treasure'])
    delete p.entities.e1.tagIds
    delete p.entities.e2.tagIds
    const bare = buildExport(p).file
    expect(bare.entities.GoldRing).not.toHaveProperty('tags')
    expect(file.version).toBe(bare.version)
  })

  it('need unique, valid technical names', () => {
    const p = project()
    p.tags!.jk.technicalName = 'Treasure'
    expect(validateProject(p).get('jk')?.some((i) => i.level === 'error')).toBe(true)
  })

  it('are found by search', () => {
    expect(searchProject(project(), { query: 'treas' }).matches.some((m) => m.target.kind === 'tag')).toBe(true)
  })
})
