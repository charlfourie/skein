/**
 * Translations (format 10): what can be translated, under which key, and
 * where each translation stands.
 *
 * Every translatable text has a stable key: a line's ID (ORDER_3f9a2c), a
 * choice's (ORDER_3f9a2c_M), Technical.name for an entity's display name, and
 * Technical.Property for a text property marked Translatable. A translation
 * stores a short hash of the source text it was made from; when the source
 * changes, the hashes no longer match and the translation is outdated. That's
 * worked out here, never stored, so it can't go stale.
 */
import { choiceTextOf, isChoiceEdge } from './choices'
import { placeholderSources } from './expr/template'
import { choiceLineIdOf, lineIdOf } from './lineIds'
import { dataString } from './nodes'
import type { Project, TranslationEntry } from './schema'

/** A short, stable hash of a source text (FNV-1a, 32 bits, as 8 hex digits). Whitespace at the ends doesn't count. */
export function sourceHash(text: string): string {
  let h = 0x811c9dc5
  const s = text.trim()
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export type SourceKind = 'line' | 'choice' | 'hub' | 'name' | 'property'

export interface SourceText {
  key: string
  kind: SourceKind
  text: string
  /** Where it lives, to open it: a line's or choice's flow and node (a choice: the line it leads to). */
  flowId?: string
  nodeId?: string
  edgeId?: string
  /** Who says it (lines), for context and per-character counts. */
  speakerId?: string | null
  entityId?: string
  propertyId?: string
}

const cache = new WeakMap<Project, Map<string, SourceText>>()

/**
 * Every text in the project that can be translated, by key, in a stable order:
 * flows (by explorer order), their lines and choices, then entity names and
 * translatable properties. Texts with no key yet (a line without an ID) or no
 * words are left out.
 */
export function sourceTexts(project: Project): Map<string, SourceText> {
  const hit = cache.get(project)
  if (hit) return hit
  const out = new Map<string, SourceText>()
  const add = (s: SourceText) => {
    if (s.key && s.text.trim() && !out.has(s.key)) out.set(s.key, s)
  }
  const flows = Object.values(project.flows).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
  for (const flow of flows) {
    const nodes = Object.values(flow.nodes).sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x || (a.id < b.id ? -1 : 1))
    for (const node of nodes) {
      const key = lineIdOf(node)
      if (node.type === 'hub') {
        if (key) add({ key, kind: 'hub', text: dataString(node, 'label'), flowId: flow.id, nodeId: node.id })
        continue
      }
      if (node.type !== 'dialogue') continue
      const speaker = typeof node.data.speakerId === 'string' && project.entities[node.data.speakerId] ? node.data.speakerId : null
      if (key) add({ key, kind: 'line', text: dataString(node, 'text'), flowId: flow.id, nodeId: node.id, speakerId: speaker })
    }
    const edges = Object.values(flow.edges).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id < b.id ? -1 : 1))
    for (const edge of edges) {
      if (!isChoiceEdge(flow, edge)) continue
      const key = choiceLineIdOf(edge)
      if (key) add({ key, kind: 'choice', text: choiceTextOf(edge), flowId: flow.id, nodeId: edge.target, edgeId: edge.id })
    }
  }
  const entities = Object.values(project.entities).sort((a, b) => a.technicalName.localeCompare(b.technicalName))
  for (const entity of entities) {
    if (!entity.technicalName) continue
    add({ key: `${entity.technicalName}.name`, kind: 'name', text: entity.name, entityId: entity.id })
    const template = project.templates[entity.templateId]
    if (!template) continue
    const props = Object.values(template.properties).sort((a, b) => a.order - b.order)
    for (const prop of props) {
      if (!prop.translatable || (prop.type !== 'text' && prop.type !== 'longText') || !prop.technicalName) continue
      const value = entity.values[prop.id] ?? prop.defaultValue
      if (typeof value === 'string') add({ key: `${entity.technicalName}.${prop.technicalName}`, kind: 'property', text: value, entityId: entity.id, propertyId: prop.id })
    }
  }
  cache.set(project, out)
  return out
}

export type TranslationStatus = 'missing' | 'draft' | 'final' | 'outdated'

/** Where a key's translation into a language stands. In the source language, "final" means proofread. */
export function translationStatus(project: Project, language: string, key: string): TranslationStatus {
  const source = sourceTexts(project).get(key)
  const entry = project.translations?.[language]?.entries[key]
  return statusOf(entry, source?.text, language === project.languages.source)
}

/** The same, from the pieces (for lists that already have them). */
export function statusOf(entry: TranslationEntry | undefined, sourceText: string | undefined, isSource = false): TranslationStatus {
  if (!entry || (!isSource && !entry.text?.trim())) return 'missing'
  if (sourceText === undefined || entry.source !== sourceHash(sourceText)) return 'outdated'
  return entry.state
}

/** What a player reading in this language sees: the translation if there is one, else the source. */
export function translatedText(project: Project, language: string | null, key: string | null, source: string): string {
  if (!language || !key || language === project.languages.source) return source
  const text = project.translations?.[language]?.entries[key]?.text
  return text?.trim() ? text : source
}

/** Translation entries whose key no longer exists in the project (a deleted line, a renamed entity), by language. */
export function unusedTranslationKeys(project: Project): Array<{ language: string; key: string }> {
  const keys = sourceTexts(project)
  const out: Array<{ language: string; key: string }> = []
  for (const [language, file] of Object.entries(project.translations ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const key of Object.keys(file.entries).sort()) if (!keys.has(key)) out.push({ language, key })
  }
  return out
}

/** A friendly name for a language tag in the reader's own language ("English (United Kingdom)"), or the tag itself. */
export function languageName(tag: string, displayIn = 'en'): string {
  if (tag === 'qps-ploc') return 'Pseudo-language'
  try {
    const names = new Intl.DisplayNames([displayIn], { type: 'language' })
    return names.of(tag) ?? tag
  } catch {
    return tag
  }
}

/** Whether a tag is safe as a language tag (and so as a file name in translations/). */
export function isLanguageTag(tag: string): boolean {
  return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(tag)
}

// ---------------------------------------------------------------------------
// Checks on a translation (shown as you type; Problems lists them in 11b)

/**
 * Placeholders the translation lost or gained compared with the source: the game
 * would show the wrong thing. Each list holds placeholder sources like `Player.Coins`.
 */
export function placeholderMismatch(source: string, translation: string): { missing: string[]; extra: string[] } {
  const want = new Set(placeholderSources(source).map(normal))
  const have = new Set(placeholderSources(translation).map(normal))
  return {
    missing: placeholderSources(source).filter((s) => !have.has(normal(s))),
    extra: placeholderSources(translation).filter((s) => !want.has(normal(s)))
  }
}

const normal = (s: string) => s.replace(/\s+/g, '')

/** The most characters a text may have: the line's own limit, else its flow's (null: no limit). */
export function lengthLimit(project: Project, source: SourceText | undefined): number | null {
  if (!source?.flowId) return null
  const flow = project.flows[source.flowId]
  if (!flow) return null
  const node = source.nodeId && source.kind === 'line' ? flow.nodes[source.nodeId] : undefined
  const own = node && typeof node.data.maxLength === 'number' && node.data.maxLength > 0 ? node.data.maxLength : null
  return own ?? flow.maxLength ?? null
}

/** How long a text is for a limit: characters as people count them (é and 👍 are one each). */
export function textLength(text: string): number {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length
}
