/**
 * Word and line counts: how much there is to write, read, translate and record,
 * per flow and per character.
 *
 * A line is a dialogue node with text. Its words are counted the same way as
 * for speaking time (time.ts), so a placeholder like {Player.Coins} counts as
 * one word, as it will be read aloud. Choice text (what the player picks from
 * a menu) is counted separately: it's written and translated, but usually not
 * recorded, and it belongs to the flow rather than to a speaker.
 */
import { choiceTextOf, isChoiceEdge } from './choices'
import { dataString } from './nodes'
import type { Project } from './schema'
import { wordCount } from './time'

export interface Tally {
  /** Dialogue lines with text. */
  lines: number
  /** Words in those lines. */
  words: number
  /** Choices with their own text. */
  choices: number
  /** Words in that choice text. */
  choiceWords: number
}

export interface Counts {
  total: Tally
  /** Flow id → its tally. */
  byFlow: Map<string, Tally>
  /** Speaker entity id (null: narration, lines with no speaker) → their lines and words. */
  bySpeaker: Map<string | null, Tally>
  /** Flow id → speaker id (or null) → their lines and words in that flow. */
  byFlowSpeaker: Map<string, Map<string | null, Tally>>
}

/** Words a minute when a line is read aloud, for the "about N minutes" estimates (recording, table reads). */
export const READ_ALOUD_WPM = 150

const empty = (): Tally => ({ lines: 0, words: 0, choices: 0, choiceWords: 0 })

const cache = new WeakMap<Project, Counts>()

/** Every count in the project. Cached per project snapshot. */
export function countProject(project: Project): Counts {
  const hit = cache.get(project)
  if (hit) return hit
  const total = empty()
  const byFlow = new Map<string, Tally>()
  const bySpeaker = new Map<string | null, Tally>()
  const byFlowSpeaker = new Map<string, Map<string | null, Tally>>()
  const tally = <K>(map: Map<K, Tally>, key: K): Tally => {
    let t = map.get(key)
    if (!t) map.set(key, (t = empty()))
    return t
  }

  for (const flow of Object.values(project.flows)) {
    const f = tally(byFlow, flow.id)
    const perSpeaker = new Map<string | null, Tally>()
    byFlowSpeaker.set(flow.id, perSpeaker)
    for (const node of Object.values(flow.nodes)) {
      if (node.type !== 'dialogue') continue
      const text = dataString(node, 'text')
      if (!text.trim()) continue
      const words = wordCount(text)
      const raw = node.data.speakerId
      const speaker = typeof raw === 'string' && project.entities[raw] ? raw : null
      for (const t of [total, f, tally(bySpeaker, speaker), tally(perSpeaker, speaker)]) {
        t.lines++
        t.words += words
      }
    }
    for (const edge of Object.values(flow.edges)) {
      if (!isChoiceEdge(flow, edge)) continue
      const text = choiceTextOf(edge)
      if (!text.trim()) continue
      const words = wordCount(text)
      for (const t of [total, f]) {
        t.choices++
        t.choiceWords += words
      }
    }
  }
  const counts = { total, byFlow, bySpeaker, byFlowSpeaker }
  cache.set(project, counts)
  return counts
}

/** "about 3 min" / "under a minute": how long the words take to read aloud. */
export function readAloud(words: number): string {
  if (words === 0) return '0 min'
  const minutes = words / READ_ALOUD_WPM
  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `about ${Math.round(minutes)} min`
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes - h * 60)
  return `about ${h} h${m ? ` ${m} min` : ''}`
}

/** Thousands separated, the same everywhere ("12,340"). */
export function formatCount(n: number): string {
  return n.toLocaleString('en-US')
}

/**
 * A spreadsheet of the counts: one row per flow and speaker, in explorer order,
 * then a total for each flow and for the whole project.
 */
export function countsCsv(project: Project): string {
  const counts = countProject(project)
  const esc = (v: string | number) => (typeof v === 'number' ? String(v) : /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const name = (id: string | null) => (id ? (project.entities[id]?.name ?? '') : '(narration)')
  const minutes = (words: number) => (words / READ_ALOUD_WPM).toFixed(1)
  const rows: Array<Array<string | number>> = [['Flow', 'Character', 'Lines', 'Words', 'Choices', 'Choice words', 'Read aloud (min)']]
  const flows = Object.values(project.flows).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  for (const flow of flows) {
    const per = counts.byFlowSpeaker.get(flow.id) ?? new Map()
    const speakers = [...per.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : name(a).localeCompare(name(b))))
    for (const s of speakers) {
      const t = per.get(s)!
      rows.push([flow.name, name(s), t.lines, t.words, '', '', minutes(t.words)])
    }
    const t = counts.byFlow.get(flow.id)!
    rows.push([flow.name, '(all)', t.lines, t.words, t.choices, t.choiceWords, minutes(t.words)])
  }
  const t = counts.total
  rows.push(['(all flows)', '(all)', t.lines, t.words, t.choices, t.choiceWords, minutes(t.words)])
  return rows.map((r) => r.map(esc).join(',')).join('\n') + '\n'
}
