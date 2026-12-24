import { AlertTriangle, Check, Undo2 } from 'lucide-react'
import { Fragment, useEffect, useRef } from 'react'
import { parseTemplate } from '@shared/expr/template'
import type { Project } from '@shared/schema'
import {
  languageName,
  lengthLimit,
  placeholderMismatch,
  sourceTexts,
  statusOf,
  textLength,
  type TranslationStatus
} from '@shared/translations'
import { setTranslation, setTranslationState } from '../../store/ops'
import { PSEUDO, pseudoText } from '@shared/localize'
import { cx } from '../../lib/cx'
import { useDraft, useDraftText } from '../../lib/drafts'
import { inputClass } from './fields'

const STATUS: Record<TranslationStatus, { label: string; className: string; hint: string }> = {
  missing: { label: 'Not translated', className: 'bg-raised text-faint', hint: 'Shown in the source language until it is translated.' },
  draft: { label: 'Draft', className: 'bg-warn/15 text-warn', hint: 'Translated, not checked yet.' },
  final: { label: 'Final', className: 'bg-ok/15 text-ok', hint: 'Translated and checked.' },
  outdated: { label: 'Outdated', className: 'bg-danger/15 text-danger', hint: 'The source changed after this was translated: check it still fits.' }
}

/** A small pill with where a translation stands. */
export function StatusPill({ status, className }: { status: TranslationStatus; className?: string }) {
  const s = STATUS[status]
  return (
    <span title={s.hint} className={cx('shrink-0 rounded px-1.5 py-px text-[10px] font-semibold', s.className, className)}>
      {s.label}
    </span>
  )
}

/**
 * Edit one text's translation: the source above it (read-only, placeholders as
 * chips you can click to insert), the translation, where it stands, and the
 * checks a game cares about (placeholders kept, length within the limit).
 */
export function TranslationField({
  project,
  language,
  textKey,
  rows = 3,
  label = 'Translation',
  focusNonce,
  className,
  compact
}: {
  project: Project
  language: string
  textKey: string | null
  rows?: number
  label?: string
  focusNonce?: number
  className?: string
  /** For lists of lines (the script view): the source as a plain line above, no heading. */
  compact?: boolean
}) {
  const source = textKey ? sourceTexts(project).get(textKey) : undefined
  const entry = textKey ? project.translations?.[language]?.entries[textKey] : undefined
  const saved = entry?.text ?? ''
  const [draft, setDraft] = useDraftText(saved)
  const save = (text: string) => {
    if (textKey && source && text !== saved) setTranslation(language, textKey, text, source.text)
  }
  const commit = useDraft(Boolean(textKey && source) && draft !== saved, () => save(draft))
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!focusNonce || !el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [focusNonce])

  if (language === PSEUDO) {
    return (
      <div className={cx('rounded-md bg-raised/50 px-2 py-1.5', className)} title="The pseudo-language: accented and stretched, to test the game. Nothing to edit.">
        <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-faint">Pseudo-language</p>
        <p className="whitespace-pre-line text-xs leading-relaxed text-muted">{source ? pseudoText(source.text) : ''}</p>
      </div>
    )
  }
  if (!textKey || !source) {
    return <p className={cx('text-2xs italic text-faint', className)}>Write the {languageName(project.languages.source)} text first, then translate it.</p>
  }

  const status = statusOf(entry, source.text)
  const insert = (placeholder: string) => {
    const el = ref.current
    const token = `{${placeholder}}`
    const at = el ? el.selectionStart : draft.length
    const end = el ? el.selectionEnd : draft.length
    const next = draft.slice(0, at) + token + draft.slice(end)
    setDraft(next)
    save(next)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + token.length, at + token.length)
    })
  }

  const { missing, extra } = draft.trim() ? placeholderMismatch(source.text, draft) : { missing: [], extra: [] }
  const limit = lengthLimit(project, source)
  const length = textLength(draft)
  const sourceLength = textLength(source.text)

  return (
    <div className={cx('flex flex-col gap-1', className)}>
      {compact ? (
        <div className="px-1" title={`${languageName(project.languages.source)} (the source)`}>
          <SourceText text={source.text} onPlaceholder={insert} />
        </div>
      ) : (
        <div className="rounded-md bg-raised/50 px-2 py-1.5">
          <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-faint">{languageName(project.languages.source)}</p>
          <SourceText text={source.text} onPlaceholder={insert} />
        </div>
      )}
      <textarea
        ref={ref}
        value={draft}
        rows={rows}
        aria-label={`${label} (${languageName(language)})`}
        placeholder={`In ${languageName(language)}…`}
        spellCheck
        lang={language}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setDraft(saved)
            e.currentTarget.blur()
          }
        }}
        className={cx(inputClass, 'resize-y leading-relaxed', compact && 'py-1 text-sm')}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={draft !== saved ? (draft.trim() ? 'draft' : 'missing') : status} />
        {limit !== null && (
          <span className={cx('text-2xs tabular-nums', length > limit ? 'font-semibold text-danger' : 'text-faint')} title="Characters, of the limit set on the line or flow">
            {length} / {limit}
          </span>
        )}
        {limit === null && draft && (
          <span className="text-2xs tabular-nums text-faint" title="Characters in the translation, and in the source">
            {length} characters ({sourceLength} in the source)
          </span>
        )}
        <span className="ml-auto" />
        {draft === saved && (status === 'draft' || status === 'outdated') && (
          <button
            type="button"
            onClick={() => setTranslationState(language, [{ key: textKey, sourceText: source.text }], 'final')}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs font-medium text-ok hover:bg-ok/10"
            title={status === 'outdated' ? 'The translation still fits the new source: mark it checked' : 'Mark this translation checked'}
          >
            <Check size={11} /> Mark final
          </button>
        )}
        {draft === saved && status === 'final' && (
          <button
            type="button"
            onClick={() => setTranslationState(language, [{ key: textKey, sourceText: source.text }], 'draft')}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs text-faint hover:bg-raised hover:text-fg"
          >
            <Undo2 size={11} /> Back to draft
          </button>
        )}
      </div>
      {(missing.length > 0 || extra.length > 0 || (limit !== null && length > limit)) && (
        <ul className="flex flex-col gap-0.5">
          {missing.length > 0 && <Warning>Missing {list(missing)}: the game would leave {missing.length === 1 ? 'it' : 'them'} out. Click a chip above to put it back.</Warning>}
          {extra.length > 0 && <Warning>{list(extra)} {extra.length === 1 ? "isn't" : "aren't"} in the source: check the spelling.</Warning>}
          {limit !== null && length > limit && <Warning>{length - limit} character{length - limit === 1 ? '' : 's'} over the limit of {limit}.</Warning>}
        </ul>
      )}
    </div>
  )
}

const list = (xs: string[]) => xs.map((x) => `{${x}}`).join(', ')

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-1 text-2xs leading-snug text-warn">
      <AlertTriangle size={11} className="mt-px shrink-0" />
      <span>{children}</span>
    </li>
  )
}

/** The source line with its placeholders as chips (click one to insert it in the translation). */
export function SourceText({ text, onPlaceholder }: { text: string; onPlaceholder?(source: string): void }) {
  const { parts } = parseTemplate(text)
  return (
    <p className="whitespace-pre-line text-xs leading-relaxed text-muted">
      {parts.map((p, i) =>
        p.kind === 'expr' ? (
          <button
            key={i}
            type="button"
            disabled={!onPlaceholder}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPlaceholder?.(p.source)}
            title={onPlaceholder ? 'Insert into the translation' : undefined}
            className="mx-px rounded bg-accent/15 px-1 font-mono text-[11px] text-accent hover:bg-accent/25 disabled:cursor-default"
          >
            {`{${p.source}}`}
          </button>
        ) : (
          <Fragment key={i}>{p.value}</Fragment>
        )
      )}
    </p>
  )
}
