import type { Project } from '@shared/schema'
import { PSEUDO, pseudoText } from '@shared/localize'
import { statusOf, type TranslationStatus } from '@shared/translations'

/** A text as shown in a language: the translation, or the source (flagged) where there's none. */
export function shownIn(project: Project, lang: string | null, key: string | null, source: string): { text: string; status: TranslationStatus } | null {
  if (!lang || !source.trim()) return null
  if (lang === PSEUDO) return { text: pseudoText(source), status: 'final' }
  const entry = key ? project.translations?.[lang]?.entries[key] : undefined
  const status = statusOf(entry, source)
  return { text: status === 'missing' ? source : (entry?.text ?? source), status }
}
