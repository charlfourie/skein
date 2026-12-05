import { readFileSync } from 'fs'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { countProject, countsCsv, readAloud } from './counts'
import { parseProject } from './parse'
import type { Project } from './schema'

const load = (file: string): Project => {
  const r = parseProject(readFileSync(`src/renderer/src/demos/${file}`, 'utf8'))
  if (!r.ok) throw new Error(r.error)
  return r.project
}

describe('word and line counts', () => {
  it('adds up: flows and speakers both sum to the total', () => {
    for (const p of [load('coffee-order.skein.json'), load('museum-heist.skein.json')]) {
      const c = countProject(p)
      const sum = (m: Map<unknown, { lines: number; words: number }>) =>
        [...m.values()].reduce((a, t) => ({ lines: a.lines + t.lines, words: a.words + t.words }), { lines: 0, words: 0 })
      expect(sum(c.byFlow)).toEqual({ lines: c.total.lines, words: c.total.words })
      expect(sum(c.bySpeaker)).toEqual({ lines: c.total.lines, words: c.total.words })
      expect(c.total.lines).toBeGreaterThan(0)
      expect(c.total.choices).toBeGreaterThan(0)
      for (const [flowId, per] of c.byFlowSpeaker) expect(sum(per)).toEqual({ lines: c.byFlow.get(flowId)!.lines, words: c.byFlow.get(flowId)!.words })
    }
  })

  it('counts a line’s words like speaking time does, placeholders as one word, and skips empty lines', () => {
    const base = load('coffee-order.skein.json')
    const flow = Object.values(base.flows)[0]
    const line = Object.values(flow.nodes).find((n) => n.type === 'dialogue')!
    const before = countProject(base).total
    const p = produce(base, (d) => {
      const n = d.flows[flow.id].nodes[line.id]
      n.data.text = 'You’ve got {Player.Coins} left — lovely!'
    })
    const after = countProject(p).total
    expect(after.lines).toBe(before.lines)
    expect(after.words).toBe(before.words - wordsOf(line.data.text) + 5) // You’ve · got · {Player.Coins} · left · lovely! (the dash isn't a word)
    const blank = produce(base, (d) => void (d.flows[flow.id].nodes[line.id].data.text = '   '))
    expect(countProject(blank).total.lines).toBe(before.lines - 1)
  })

  it('writes a CSV with a row per flow and speaker, and totals', () => {
    const p = load('coffee-order.skein.json')
    const csv = countsCsv(p).trim().split('\n')
    expect(csv[0]).toBe('Flow,Character,Lines,Words,Choices,Choice words,Read aloud (min)')
    expect(csv.some((r) => r.startsWith('The Order,Pip the Barista,'))).toBe(true)
    const t = countProject(p).total
    expect(csv.at(-1)).toBe(`(all flows),(all),${t.lines},${t.words},${t.choices},${t.choiceWords},${(t.words / 150).toFixed(1)}`)
  })

  it('says how long reading aloud takes', () => {
    expect(readAloud(0)).toBe('0 min')
    expect(readAloud(100)).toBe('under a minute')
    expect(readAloud(1500)).toBe('about 10 min')
    expect(readAloud(150 * 75)).toBe('about 1 h 15 min')
  })
})

function wordsOf(text: unknown): number {
  return typeof text === 'string' ? text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0
}
