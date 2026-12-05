import { readFileSync } from 'fs'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { buildExport } from './export/build'
import { compile } from './expr/check'
import { parseProject } from './parse'
import { collectProblems } from './problems'
import type { Project } from './schema'
import { serializeProject } from './serialize'
import { nodeTakes, timeEnabled } from './time'

const heist = (): Project => {
  const r = parseProject(readFileSync('src/renderer/src/demos/museum-heist.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  return r.project
}
const off = (p: Project) => produce(p, (d) => void (d.state.time.enabled = false))

describe('story time switched off', () => {
  it('is on unless switched off, and the setting survives a save', () => {
    expect(timeEnabled(heist())).toBe(true)
    const p = off(heist())
    expect(timeEnabled(p)).toBe(false)
    const back = parseProject(serializeProject(p))
    if (!back.ok) throw new Error(back.error)
    expect(back.project.state.time.enabled).toBe(false)
  })

  it('means nothing takes time, and Time can’t be read or moved on', () => {
    const on = heist()
    const p = off(on)
    const nodes = Object.values(on.flows).flatMap((f) => Object.values(f.nodes))
    expect(nodes.some((n) => nodeTakes(on, n))).toBe(true)
    expect(nodes.some((n) => nodeTakes(p, n))).toBe(false)
    expect(compile(on, 'Time.Day > 1', 'condition').ok).toBe(true)
    for (const [src, mode] of [['Time.Day > 1', 'condition'], ['pass 30m', 'action'], ['advance until Dawn', 'action']] as const) {
      const r = compile(p, src, mode)
      expect(r.ok).toBe(false)
      expect(r.diagnostics[0].message).toMatch(/Time is switched off/)
    }
  })

  it('keeps the rules and phases but exports no rules and reports nothing about them', () => {
    const on = heist()
    const p = off(on)
    expect(Object.keys(p.state.rules).length).toBeGreaterThan(0)
    expect(buildExport(on).file.state.rules.length).toBeGreaterThan(0)
    expect(buildExport(p).file.state.rules).toEqual([])
    const broken = produce(p, (d) => void (Object.values(d.state.rules)[0].condition = 'Nope.Nothing'))
    expect(collectProblems(broken).filter((x) => x.place.kind === 'rule' || x.group === 'Time and rules')).toEqual([])
  })
})
