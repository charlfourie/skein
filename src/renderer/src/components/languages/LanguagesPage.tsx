import { AlertTriangle, Check, CheckCheck, Crosshair, Search, Undo2, Volume2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Project } from '@shared/schema'
import { wordCount } from '@shared/time'
import {
  languageName,
  lengthLimit,
  placeholderMismatch,
  sourceTexts,
  statusOf,
  textLength,
  type SourceText,
  type TranslationStatus
} from '@shared/translations'
import { formatCount } from '@shared/counts'
import { cx } from '../../lib/cx'
import { useDraft, useDraftText } from '../../lib/drafts'
import { useProjectStore } from '../../store/projectStore'
import { setProofread, setSourceText, setTranslation, setTranslationState } from '../../store/ops'
import { useUi } from '../../store/ui'
import { canSpeak, speak } from '../../store/voices'
import { Languages } from '../inspector/Languages'
import { inputClass } from '../ui/fields'
import { SourceText as SourceWithChips, StatusPill } from '../ui/TranslationField'

type Filter = 'all' | 'todo' | TranslationStatus
const PAGE = 150

const KIND_LABEL: Record<SourceText['kind'], string> = { line: 'Line', choice: 'Choice', hub: 'Hub label', name: 'Name', property: 'Property' }

/** In the source language, the same four states read as proofreading. */
const PROOF_LABEL: Record<TranslationStatus, string> = { missing: 'Not proofread', draft: 'Not proofread', final: 'Proofread', outdated: 'Changed since' }

/**
 * Every translatable text in one table, for one language at a time: where it
 * stands, filters to find what's left, editing in place, and Mark final for one
 * text or a whole selection. The source language's tab is for proofreading.
 */
export function LanguagesPage({ project }: { project: Project }) {
  const { source, targets } = project.languages
  const viewLanguage = useUi((s) => s.viewLanguage)
  const [lang, setLang] = useState<string>(() => (viewLanguage && targets.includes(viewLanguage) ? viewLanguage : (targets[0] ?? source)))
  useEffect(() => {
    if (lang !== source && !targets.includes(lang)) setLang(targets[0] ?? source)
  }, [lang, source, targets])
  const isSource = lang === source
  const [filter, setFilter] = useState<Filter>('all')
  const [flowId, setFlowId] = useState('')
  const [speakerId, setSpeakerId] = useState('')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  useEffect(() => {
    setPicked(new Set())
    setShown(PAGE)
  }, [lang, filter, flowId, speakerId, query])
  // Draft and Outdated aren't offered when proofreading: don't leave a filter on that can't be seen.
  useEffect(() => {
    if (isSource && (filter === 'draft' || filter === 'outdated')) setFilter('all')
  }, [isSource, filter])

  const all = useMemo(() => [...sourceTexts(project).values()], [project])
  const statusFor = (s: SourceText) => statusOf(project.translations?.[lang]?.entries[s.key], s.text, isSource)
  const counts = useMemo(() => {
    const c: Record<TranslationStatus, { texts: number; words: number }> = {
      missing: { texts: 0, words: 0 },
      draft: { texts: 0, words: 0 },
      final: { texts: 0, words: 0 },
      outdated: { texts: 0, words: 0 }
    }
    for (const s of all) {
      const st = statusOf(project.translations?.[lang]?.entries[s.key], s.text, isSource)
      c[st].texts++
      c[st].words += wordCount(s.text)
    }
    return c
  }, [all, project, lang, isSource])

  const q = query.trim().toLowerCase()
  const rows = all.filter((s) => {
    const st = statusFor(s)
    if (filter === 'todo' ? st !== 'missing' && st !== 'outdated' : filter !== 'all' && st !== filter) return false
    if (flowId && s.flowId !== flowId) return false
    if (speakerId && (s.speakerId ?? s.entityId ?? '') !== speakerId) return false
    if (q) {
      const t = project.translations?.[lang]?.entries[s.key]?.text ?? ''
      if (!s.text.toLowerCase().includes(q) && !t.toLowerCase().includes(q) && !s.key.toLowerCase().includes(q)) return false
    }
    return true
  })

  if (targets.length === 0) {
    return (
      <div className="mt-6 max-w-md rounded-lg border border-line bg-panel/50 p-4">
        <p className="mb-3 text-sm text-muted">
          Add a language to translate the story into. The table of everything to translate appears here once there is one.
        </p>
        <Languages project={project} />
      </div>
    )
  }

  const total = all.length
  const done = counts.final.texts
  const flows = Object.values(project.flows).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  const people = [...new Set(all.map((s) => s.speakerId).filter((x): x is string => Boolean(x)))]
    .map((id) => project.entities[id])
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name))
  const pickedRows = rows.filter((s) => picked.has(s.key))
  const markable = (state: 'final' | 'draft') =>
    pickedRows.filter((s) => {
      const st = statusFor(s)
      if (isSource) return state === 'final' ? st !== 'final' : st === 'final' || st === 'outdated'
      return state === 'final' ? st === 'draft' || st === 'outdated' : st === 'final'
    })

  const FILTERS: Array<{ id: Filter; label: string; n: number }> = [
    { id: 'all', label: 'All', n: total },
    { id: 'todo', label: isSource ? 'To proofread' : 'To translate', n: counts.missing.texts + counts.outdated.texts + (isSource ? counts.draft.texts : 0) },
    ...(isSource
      ? []
      : ([
          { id: 'draft', label: 'Draft', n: counts.draft.texts },
          { id: 'outdated', label: 'Outdated', n: counts.outdated.texts }
        ] as Array<{ id: Filter; label: string; n: number }>)),
    { id: 'final', label: isSource ? 'Proofread' : 'Final', n: counts.final.texts }
  ]

  return (
    <div className="mt-5 flex flex-col gap-4">
      <div role="tablist" aria-label="Language" className="flex flex-wrap items-center gap-1">
        {targets.map((t) => (
          <LangTab key={t} active={lang === t} onClick={() => setLang(t)} label={languageName(t)} tag={t} />
        ))}
        <span className="mx-1 h-4 w-px bg-line" />
        <LangTab active={isSource} onClick={() => setLang(source)} label={`Proofreading (${languageName(source)})`} tag={source} />
      </div>

      <div className="rounded-lg border border-line bg-panel/50 px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-xs text-muted">
          <span>
            <strong className="text-base font-semibold text-fg">{formatCount(done)}</strong> of {formatCount(total)} texts{' '}
            {isSource ? 'proofread' : 'final'}
          </span>
          {!isSource && (
            <>
              <span>{formatCount(counts.draft.texts)} drafts</span>
              <span className={counts.outdated.texts ? 'text-danger' : ''}>{formatCount(counts.outdated.texts)} outdated</span>
              <span>
                {formatCount(counts.missing.words + counts.outdated.words)} words to translate
                <span className="text-faint"> (not translated or outdated)</span>
              </span>
            </>
          )}
          {isSource && counts.outdated.texts > 0 && <span className="text-danger">{formatCount(counts.outdated.texts)} changed since proofreading</span>}
        </div>
        <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
          <div className="bg-ok" style={{ width: `${(counts.final.texts / Math.max(1, total)) * 100}%` }} />
          {!isSource && <div className="bg-warn" style={{ width: `${(counts.draft.texts / Math.max(1, total)) * 100}%` }} />}
          <div className="bg-danger" style={{ width: `${(counts.outdated.texts / Math.max(1, total)) * 100}%` }} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-0.5 rounded-md bg-bg p-0.5 ring-1 ring-line compact:flex-wrap">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cx('flex h-6 items-center gap-1 rounded px-2 text-2xs font-medium compact:h-9', filter === f.id ? 'bg-raised text-fg' : 'text-faint hover:text-fg')}
            >
              {f.label}
              <span className="tabular-nums text-faint">{f.n}</span>
            </button>
          ))}
        </div>
        <select aria-label="Flow" value={flowId} onChange={(e) => setFlowId(e.target.value)} className={cx(inputClass, '!h-7 !w-auto max-w-[220px] py-0 text-xs compact:!h-10 compact:!w-0 compact:min-w-[8rem] compact:flex-1')}>
          <option value="">Every flow</option>
          {flows.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <select aria-label="Character" value={speakerId} onChange={(e) => setSpeakerId(e.target.value)} className={cx(inputClass, '!h-7 !w-auto max-w-[220px] py-0 text-xs compact:!h-10 compact:!w-0 compact:min-w-[8rem] compact:flex-1')}>
          <option value="">Every character</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <label className="relative ml-auto compact:ml-0 compact:w-full">
          <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-faint" />
          <input
            aria-label="Find text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find text or ID"
            className={cx(inputClass, '!h-7 !w-48 py-0 pl-6 text-xs compact:!h-10 compact:!w-full')}
          />
        </label>
      </div>

      {picked.size > 0 && (
        <div className="sticky top-0 z-10 flex items-center gap-2 rounded-md border border-accent/40 bg-panel px-3 py-1.5 text-xs shadow-pop">
          <span className="text-muted">{picked.size} selected</span>
          <button
            type="button"
            disabled={markable('final').length === 0}
            onClick={() => {
              const items = markable('final').map((s) => ({ key: s.key, sourceText: s.text }))
              if (isSource) setProofread(items, true)
              else setTranslationState(lang, items, 'final')
            }}
            className="flex items-center gap-1 rounded px-2 py-0.5 font-medium text-ok hover:bg-ok/10 disabled:opacity-40"
          >
            <CheckCheck size={12} /> {isSource ? 'Mark proofread' : 'Mark final'} ({markable('final').length})
          </button>
          <button
            type="button"
            disabled={markable('draft').length === 0}
            onClick={() => {
              const items = markable('draft').map((s) => ({ key: s.key, sourceText: s.text }))
              if (isSource) setProofread(items, false)
              else setTranslationState(lang, items, 'draft')
            }}
            className="flex items-center gap-1 rounded px-2 py-0.5 text-faint hover:bg-raised hover:text-fg disabled:opacity-40"
          >
            <Undo2 size={12} /> {isSource ? 'Not proofread' : 'Back to draft'} ({markable('draft').length})
          </button>
          <button type="button" onClick={() => setPicked(new Set())} className="ml-auto text-faint hover:text-fg">
            Clear
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-faint">
          {total === 0 ? 'Nothing to translate yet: write some lines first.' : 'Nothing matches these filters.'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="grid grid-cols-[28px_minmax(120px,0.7fr)_minmax(0,1.2fr)_minmax(0,1.6fr)] compact:flex items-center gap-3 border-b border-line bg-panel/70 px-3 py-1.5 text-2xs font-semibold uppercase tracking-wider text-faint">
            <input
              type="checkbox"
              aria-label="Select all shown"
              checked={rows.slice(0, shown).every((s) => picked.has(s.key))}
              onChange={(e) => setPicked(e.target.checked ? new Set(rows.slice(0, shown).map((s) => s.key)) : new Set())}
            />
            <span className="compact:hidden">Where</span>
            <span className="compact:hidden">{isSource ? 'Status' : languageName(source)}</span>
            <span>{isSource ? `Text (${languageName(source)})` : languageName(lang)}</span>
          </div>
          {rows.slice(0, shown).map((s) => (
            <Row
              key={s.key}
              project={project}
              lang={lang}
              isSource={isSource}
              s={s}
              status={statusFor(s)}
              picked={picked.has(s.key)}
              onPick={(on) =>
                setPicked((prev) => {
                  const next = new Set(prev)
                  if (on) next.add(s.key)
                  else next.delete(s.key)
                  return next
                })
              }
            />
          ))}
          {rows.length > shown && (
            <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full border-t border-line py-2 text-xs text-accent hover:bg-raised/50">
              Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function LangTab({ active, onClick, label, tag }: { active: boolean; onClick(): void; label: string; tag: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cx('flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors', active ? 'bg-accent/15 text-fg ring-1 ring-accent/40' : 'text-muted hover:bg-raised hover:text-fg')}
    >
      {label}
      <span className="font-mono text-2xs text-faint">{tag}</span>
    </button>
  )
}

function Row({
  project,
  lang,
  isSource,
  s,
  status,
  picked,
  onPick
}: {
  project: Project
  lang: string
  isSource: boolean
  s: SourceText
  status: TranslationStatus
  picked: boolean
  onPick(on: boolean): void
}) {
  const focusNode = useProjectStore((st) => st.focusNode)
  const select = useProjectStore((st) => st.select)
  const flow = s.flowId ? project.flows[s.flowId] : undefined
  const speaker = s.speakerId ? project.entities[s.speakerId] : s.entityId ? project.entities[s.entityId] : undefined
  const open = () => {
    if (s.flowId && s.nodeId) focusNode(s.flowId, s.nodeId)
    else if (s.entityId) select({ kind: 'entity', id: s.entityId })
  }
  return (
    <div className={cx('grid grid-cols-[28px_minmax(120px,0.7fr)_minmax(0,1.2fr)_minmax(0,1.6fr)] items-start gap-3 compact:grid-cols-[28px_minmax(0,1fr)] compact:gap-y-1.5 compact:[&>*:nth-child(n+3)]:col-start-2 border-b border-line/60 px-3 py-2 last:border-b-0', picked && 'bg-accent/5')}>
      <input type="checkbox" aria-label={`Select ${s.key}`} checked={picked} onChange={(e) => onPick(e.target.checked)} className="mt-1" />
      <div className="min-w-0">
        <button type="button" onClick={open} className="group flex max-w-full items-center gap-1 text-left text-xs text-muted hover:text-accent" title="Open it">
          <span className="truncate">{speaker?.name ?? (s.kind === 'line' ? 'Narration' : KIND_LABEL[s.kind])}</span>
          <Crosshair size={10} className="shrink-0 opacity-0 group-hover:opacity-100 touch:opacity-100" />
        </button>
        <p className="truncate text-2xs text-faint">
          {speaker && s.kind !== 'line' ? `${KIND_LABEL[s.kind]} · ` : ''}
          {flow?.name ?? ''}
        </p>
        <p className="truncate font-mono text-[10px] text-faint/80">{s.key}</p>
      </div>
      {isSource ? (
        <ProofreadCell s={s} status={status} />
      ) : (
        <div className="pt-0.5">
          <SourceWithChips text={s.text} />
        </div>
      )}
      {isSource ? <SourceEditor s={s} /> : <TranslationCell project={project} lang={lang} s={s} status={status} />}
    </div>
  )
}

/** One translation, edited in place: saved on leaving the box, with where it stands and its checks. */
function TranslationCell({ project, lang, s, status }: { project: Project; lang: string; s: SourceText; status: TranslationStatus }) {
  const saved = project.translations?.[lang]?.entries[s.key]?.text ?? ''
  const [draft, setDraft] = useDraftText(saved)
  const dirty = draft !== saved
  const commit = useDraft(dirty, () => dirty && setTranslation(lang, s.key, draft, s.text))
  const { missing, extra } = draft.trim() ? placeholderMismatch(s.text, draft) : { missing: [], extra: [] }
  const limit = lengthLimit(project, s)
  const length = textLength(draft)
  const rows = Math.max(1, Math.ceil(Math.max(draft.length, s.text.length) / 60))
  return (
    <div className="flex flex-col gap-1">
      <textarea
        value={draft}
        rows={rows}
        lang={lang}
        aria-label={`${s.key} in ${languageName(lang)}`}
        placeholder="Not translated yet"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setDraft(saved)
            e.currentTarget.blur()
          }
        }}
        className={cx(inputClass, 'resize-y py-1 text-xs leading-relaxed')}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={dirty ? (draft.trim() ? 'draft' : 'missing') : status} />
        {limit !== null && <span className={cx('text-2xs tabular-nums', length > limit ? 'font-semibold text-danger' : 'text-faint')}>{length} / {limit}</span>}
        {(missing.length > 0 || extra.length > 0) && (
          <span className="flex items-center gap-1 text-2xs text-warn" title={[missing.length && `Missing ${missing.map((x) => `{${x}}`).join(', ')}`, extra.length && `Not in the source: ${extra.map((x) => `{${x}}`).join(', ')}`].filter(Boolean).join('\n')}>
            <AlertTriangle size={10} /> placeholders
          </span>
        )}
        {canSpeak() && (draft.trim() || s.text) && (
          <button
            type="button"
            onClick={() => speak(project.meta.id, s.speakerId ?? null, draft.trim() || s.text, draft.trim() ? lang : project.languages.source)}
            className="rounded p-0.5 text-faint hover:bg-raised hover:text-fg"
            aria-label="Hear it"
            title={draft.trim() ? `Hear it in ${languageName(lang)}` : 'Hear the source (not translated yet)'}
          >
            <Volume2 size={11} />
          </button>
        )}
        {!dirty && (status === 'draft' || status === 'outdated') && (
          <button
            type="button"
            onClick={() => setTranslationState(lang, [{ key: s.key, sourceText: s.text }], 'final')}
            className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs font-medium text-ok hover:bg-ok/10"
          >
            <Check size={10} /> Mark final
          </button>
        )}
      </div>
    </div>
  )
}

function ProofreadCell({ s, status }: { s: SourceText; status: TranslationStatus }) {
  const proofread = status === 'final'
  return (
    <div className="flex flex-col items-start gap-1 pt-0.5">
      <span
        className={cx(
          'rounded px-1.5 py-px text-[10px] font-semibold',
          proofread ? 'bg-ok/15 text-ok' : status === 'outdated' ? 'bg-danger/15 text-danger' : 'bg-raised text-faint'
        )}
        title={status === 'outdated' ? 'Edited after it was proofread' : undefined}
      >
        {PROOF_LABEL[status]}
      </span>
      <button
        type="button"
        onClick={() => setProofread([{ key: s.key, sourceText: s.text }], !proofread)}
        className={cx('flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs', proofread ? 'text-faint hover:bg-raised hover:text-fg' : 'font-medium text-ok hover:bg-ok/10')}
      >
        {proofread ? (
          <>
            <Undo2 size={10} /> Not proofread
          </>
        ) : (
          <>
            <Check size={10} /> Proofread
          </>
        )}
      </button>
    </div>
  )
}

/** The source text itself, editable in place for a proofreader (it changes the line, choice or name everywhere). */
function SourceEditor({ s }: { s: SourceText }) {
  const [draft, setDraft] = useDraftText(s.text)
  const typed = draft !== s.text && draft.trim() !== ''
  const commit = useDraft(typed, () => typed && setSourceText(s, draft))
  return (
    <textarea
      value={draft}
      rows={Math.max(1, Math.ceil(draft.length / 60))}
      aria-label={`${s.key} text`}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setDraft(s.text)
          e.currentTarget.blur()
        }
      }}
      className={cx(inputClass, 'resize-y py-1 text-xs leading-relaxed')}
    />
  )
}
