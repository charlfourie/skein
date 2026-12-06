import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { countProject, formatCount } from './counts'
import { parseProject } from './parse'
import { reviewScriptHtml } from './reviewScript'
import type { Project } from './schema'

const load = (file: string): Project => {
  const r = parseProject(readFileSync(`src/renderer/src/demos/${file}`, 'utf8'))
  if (!r.ok) throw new Error(r.error)
  return r.project
}
const base = { lineIds: true, logic: true, characterId: null, notes: true, date: '5 December 2026' }

describe('review script', () => {
  it('is one self-contained page: cover counts, every flow, every line once', () => {
    const p = load('museum-heist.skein.json')
    const html = reviewScriptHtml(p, base)
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).not.toMatch(/<(link|img)\b[^>]*(src|href)="https?:/) // nothing fetched from anywhere
    expect(html).toContain(`<dd>${formatCount(countProject(p).total.words)}</dd>`)
    for (const f of Object.values(p.flows)) expect(html).toContain(`id="flow-${f.id}"`)
    const lineIds = Object.values(p.flows).flatMap((f) => Object.values(f.nodes)).filter((n) => n.type === 'dialogue').map((n) => n.data.lineId).filter((x): x is string => typeof x === 'string')
    for (const id of lineIds) expect(html.split(`data-line="${id}"`).length - 1).toBe(1)
    expect(html).toContain('Download notes (.csv)')
  })

  it('leaves out what was switched off', () => {
    const p = load('coffee-order.skein.json')
    const plain = reviewScriptHtml(p, { ...base, lineIds: false, logic: false, notes: false })
    expect(plain).not.toContain('class="id"')
    expect(plain).not.toContain('class="logic"')
    expect(plain).not.toContain('contenteditable')
    expect(plain).not.toContain('<script')
    expect(reviewScriptHtml(p, base)).toContain('class="logic"')
  })

  it('picks out one character for an actor’s copy', () => {
    const p = load('coffee-order.skein.json')
    const pip = Object.values(p.entities).find((e) => e.technicalName === 'Pip')!
    const html = reviewScriptHtml(p, { ...base, characterId: pip.id })
    expect(html).toContain('Review script for Pip the Barista')
    expect(html).toMatch(/class="row line mine"/)
    expect(html).toMatch(/class="row line cue"/)
  })

  it('can cover just some flows, and says so', () => {
    const p = load('museum-heist.skein.json')
    const first = Object.values(p.flows).sort((a, b) => a.order - b.order)[0]
    const html = reviewScriptHtml(p, { ...base, flowIds: [first.id] })
    expect(html).toContain('1 of 3 flows')
    expect(html.match(/<section class="flow"/g)).toHaveLength(1)
  })

  it('escapes what writers type', () => {
    const p = load('coffee-order.skein.json')
    const flow = Object.values(p.flows)[0]
    const line = Object.values(flow.nodes).find((n) => n.type === 'dialogue')!
    line.data.text = '<script>alert(1)</script> & "quotes"'
    const html = reviewScriptHtml(p, { ...base, notes: false })
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;')
    expect(html).not.toContain('<script>alert(1)')
  })
})
