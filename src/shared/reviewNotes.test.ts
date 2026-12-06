import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { parseProject } from './parse'
import { parseCsv, planReviewNotes, readReviewNotes } from './reviewNotes'
import type { Project } from './schema'

const coffee = (): Project => {
  const r = parseProject(readFileSync('src/renderer/src/demos/coffee-order.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  return r.project
}

describe('review notes', () => {
  it('reads CSV the way spreadsheets write it', () => {
    expect(parseCsv('﻿a,b\r\n"one, two","say ""hi""\nthen go"\r\n\r\n')).toEqual([
      ['a', 'b'],
      ['one, two', 'say "hi"\nthen go']
    ])
  })

  it('refuses a file that isn’t review notes', () => {
    expect(readReviewNotes('Name,Age\nPip,30\n').ok).toBe(false)
    expect(readReviewNotes('').ok).toBe(false)
  })

  it('matches by node ID, then line ID; skips duplicates; reports the rest', () => {
    const p = coffee()
    const flow = Object.values(p.flows)[0]
    const lines = Object.values(flow.nodes).filter((n) => n.type === 'dialogue')
    const [a, b] = lines
    const lineB = String(b.data.lineId)
    const csv = [
      'Note,Line ID,Flow,Character,Line,Node ID', // reordered columns
      `Too formal,,The Order,Pip,,${a.id}`,
      `"Shorter, please",${lineB.toLowerCase()},,,,`,
      `"Shorter, please",${lineB},,,,`,
      'Who says this?,ORDER_000000,,,,gone',
      ',ORDER_ignored,,,,'
    ].join('\n')
    const read = readReviewNotes(csv)
    if (!read.ok) throw new Error(read.error)
    expect(read.notes).toHaveLength(4)
    const plan = planReviewNotes(p, read.notes)
    expect(plan.add.map((n) => [n.targetNodeId, n.note])).toEqual([
      [a.id, 'Too formal'],
      [b.id, 'Shorter, please']
    ])
    expect(plan.duplicates).toHaveLength(1)
    expect(plan.unmatched.map((n) => n.note)).toEqual(['Who says this?'])

    // Once imported, the same notes are duplicates.
    flow.comments = { c1: { id: 'c1', nodeId: a.id, author: 'R', text: 'Too formal', createdAt: '' } }
    expect(planReviewNotes(p, read.notes).add.map((n) => n.note)).toEqual(['Shorter, please'])
  })
})
