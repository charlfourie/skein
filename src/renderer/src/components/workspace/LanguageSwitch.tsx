import { Languages as LanguagesIcon } from 'lucide-react'
import type { Project } from '@shared/schema'
import { languageName } from '@shared/translations'
import { useUi, useViewLanguage } from '../../store/ui'
import { cx } from '../../lib/cx'

/**
 * Which language the canvas, script view and inspector show. Only there when
 * the project is translated into something (set under Languages in the project).
 */
export function LanguageSwitch({ project }: { project: Project }) {
  const lang = useViewLanguage(project)
  const set = useUi((s) => s.setViewLanguage)
  const { source, targets } = project.languages
  if (targets.length === 0) return null
  return (
    <label
      className={cx(
        'mb-1 flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 ring-1 transition-colors',
        lang ? 'bg-accent/10 text-accent ring-accent/40' : 'bg-bg text-faint ring-line hover:text-fg'
      )}
      title={lang ? `Showing ${languageName(lang)}: edits change the translation, not the ${languageName(source)} text` : 'Show the story in another language'}
    >
      <LanguagesIcon size={12} />
      <select
        aria-label="Language shown"
        value={lang ?? ''}
        onChange={(e) => set(e.target.value || null)}
        className="cursor-pointer bg-transparent pr-0.5 text-2xs font-medium outline-none"
      >
        <option value="">{languageName(source)} (written in)</option>
        {targets.map((t) => (
          <option key={t} value={t}>
            {languageName(t)}
          </option>
        ))}
      </select>
    </label>
  )
}
