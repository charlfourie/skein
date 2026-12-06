/**
 * Bringing review notes back: the CSV that a review script's "Download notes"
 * makes (Flow, Line ID, Character, Line, Note, Node ID) becomes comment
 * threads on the lines the notes were written beside.
 *
 * A note finds its line by node ID first (exact, even for stage directions),
 * then by line ID (which survives a line being moved to another flow). Notes
 * that match nothing (the line was deleted since) are reported, not dropped
 * silently; notes already on their line word for word are skipped, so
 * importing the same file twice does nothing the second time.
 */
import { dataString } from './nodes'
import type { Project } from './schema'

export interface ReviewNote {
  flow: string
  lineId: string
  character: string
  line: string
  note: string
  nodeId: string
}

export interface NotePlan {
  /** Notes to add, each with where it goes. */
  add: Array<ReviewNote & { flowId: string; targetNodeId: string }>
  /** Notes already on their line (same text). */
  duplicates: ReviewNote[]
  /** Notes whose line can't be found. */
  unmatched: ReviewNote[]
}

/** Split CSV text into rows (quotes, doubled quotes, commas and line breaks inside quotes, CRLF or LF, a BOM). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim()))
}

/** Read a notes CSV. Columns are found by their headings, so a reviewer's spreadsheet app reordering them is fine. */
export function readReviewNotes(text: string): { ok: true; notes: ReviewNote[] } | { ok: false; error: string } {
  const rows = parseCsv(text)
  if (!rows.length) return { ok: false, error: 'The file is empty.' }
  const head = rows[0].map((h) => h.trim().toLowerCase())
  const col = (name: string) => head.indexOf(name)
  const note = col('note')
  if (note < 0 || (col('line id') < 0 && col('node id') < 0)) {
    return { ok: false, error: 'This doesn’t look like review notes from Skein: it needs a Note column and a Line ID or Node ID column.' }
  }
  const get = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : '')
  const notes = rows
    .slice(1)
    .map((r) => ({ flow: get(r, 'flow'), lineId: get(r, 'line id'), character: get(r, 'character'), line: get(r, 'line'), note: get(r, 'note'), nodeId: get(r, 'node id') }))
    .filter((n) => n.note)
  return { ok: true, notes }
}

/** Where each note goes. */
export function planReviewNotes(project: Project, notes: ReviewNote[]): NotePlan {
  const byNode = new Map<string, string>() // node id → flow id
  const byLine = new Map<string, { flowId: string; nodeId: string }>()
  for (const flow of Object.values(project.flows)) {
    for (const node of Object.values(flow.nodes)) {
      byNode.set(node.id, flow.id)
      const lineId = dataString(node, 'lineId')
      if (lineId) byLine.set(lineId.toUpperCase(), { flowId: flow.id, nodeId: node.id })
    }
  }
  const plan: NotePlan = { add: [], duplicates: [], unmatched: [] }
  const seen = new Set<string>()
  for (const n of notes) {
    const flowId = n.nodeId ? byNode.get(n.nodeId) : undefined
    const target = flowId ? { flowId, nodeId: n.nodeId } : n.lineId ? byLine.get(n.lineId.toUpperCase()) : undefined
    if (!target) {
      plan.unmatched.push(n)
      continue
    }
    const key = `${target.nodeId}\u0000${n.note}`
    const existing = Object.values(project.flows[target.flowId].comments ?? {}).some((c) => c.nodeId === target.nodeId && c.text.trim() === n.note)
    if (existing || seen.has(key)) {
      plan.duplicates.push(n)
      continue
    }
    seen.add(key)
    plan.add.push({ ...n, flowId: target.flowId, targetNodeId: target.nodeId })
  }
  return plan
}
