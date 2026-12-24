import { X } from 'lucide-react'
import type { Project } from '@shared/schema'
import { isLanguageTag, languageName, sourceTexts, translationStatus } from '@shared/translations'
import { addTargetLanguage, removeTargetLanguage, setSourceLanguage } from '../../store/ops'
import { inputClass } from '../ui/fields'
import { cx } from '../../lib/cx'
import { useDraft, useDraftText } from '../../lib/drafts'

/** Common tags offered as suggestions; any BCP 47 tag can be typed. */
const SUGGESTED = [
  'en', 'en-US', 'en-GB', 'en-AU', 'af', 'ar', 'cs', 'da', 'de', 'el', 'es', 'es-419', 'fi', 'fr', 'fr-CA', 'he', 'hi', 'hu', 'id',
  'it', 'ja', 'ko', 'nl', 'no', 'pl', 'pt-BR', 'pt-PT', 'ro', 'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'xh', 'zh-Hans', 'zh-Hant', 'zu'
]

/** "en-GB" from "EN_gb" or "en-gb": the case BCP 47 tags are usually written in. */
export function tidyTag(raw: string): string {
  const parts = raw.trim().replace(/_/g, '-').split('-').filter(Boolean)
  return parts
    .map((p, i) => (i === 0 ? p.toLowerCase() : p.length === 2 ? p.toUpperCase() : p.length === 4 ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p))
    .join('-')
}

/** Project settings: the language the story is written in, and the ones it's translated into. */
export function Languages({ project }: { project: Project }) {
  const { source, targets } = project.languages
  const total = sourceTexts(project).size
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted">Written in</span>
        <TagInput
          key={source}
          initial={source}
          onCommit={(tag) => setSourceLanguage(tag)}
          taken={targets}
          label="Source language"
        />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted">Translated into</span>
        <div className="flex min-w-0 flex-col gap-1">
          {targets.map((tag) => {
            const done = [...sourceTexts(project).keys()].filter((k) => translationStatus(project, tag, k) === 'final').length
            return (
              <div key={tag} className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-xs">
                <span className="truncate text-fg">{languageName(tag)}</span>
                <span className="shrink-0 font-mono text-2xs text-faint">{tag}</span>
                <span className="ml-auto shrink-0 whitespace-nowrap text-2xs text-faint" title="Texts marked final, of all texts to translate">
                  {done} / {total} final
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${languageName(tag)}`}
                  title="Remove this language and its translations"
                  className="rounded p-0.5 text-faint hover:bg-hover hover:text-fg"
                  onClick={async () => {
                    const entries = Object.keys(project.translations?.[tag]?.entries ?? {}).length
                    if (entries > 0) {
                      const ok = await window.api.confirm({
                        message: `Remove ${languageName(tag)}?`,
                        detail: `Its ${entries} translation${entries === 1 ? '' : 's'} go too. Undo brings them back.`,
                        confirmLabel: 'Remove'
                      })
                      if (!ok) return
                    }
                    removeTargetLanguage(tag)
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            )
          })}
          <TagInput key={targets.join()} initial="" placeholder="Add: en-GB, de, pt-BR…" onCommit={(tag) => addTargetLanguage(tag)} taken={[source, ...targets]} label="Add language" />
        </div>
      </div>
    </div>
  )
}

function TagInput({ initial, onCommit, taken, placeholder, label }: { initial: string; onCommit(tag: string): void; taken: string[]; placeholder?: string; label: string }) {
  const [draft, setDraft] = useDraftText(initial)
  const tag = tidyTag(draft)
  const error = !draft.trim()
    ? null
    : !isLanguageTag(tag)
      ? 'Use a language tag such as en, en-GB or pt-BR.'
      : tag !== initial && taken.includes(tag)
        ? 'Already in the list.'
        : null
  const commit = useDraft(draft.trim() !== '' && !error && tag !== initial, () => {
    if (!draft.trim() || error) return setDraft(initial)
    if (tag !== initial) onCommit(tag)
    if (!initial) setDraft('')
  })
  const listId = `lang-suggest-${label.replace(/\W/g, '')}`
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2">
        <input
          aria-label={label}
          value={draft}
          placeholder={placeholder}
          list={listId}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setDraft(initial)
          }}
          className={cx(inputClass, 'min-w-0 flex-1 font-mono text-xs', error && 'border-danger/70')}
        />
        {draft.trim() && !error && <span className="max-w-[45%] shrink-0 truncate text-2xs text-muted">{languageName(tag)}</span>}
      </div>
      <datalist id={listId}>
        {SUGGESTED.filter((t) => !taken.includes(t)).map((t) => (
          <option key={t} value={t}>
            {languageName(t)}
          </option>
        ))}
      </datalist>
      {error && <p className="mt-0.5 text-2xs text-danger">{error}</p>}
    </div>
  )
}
