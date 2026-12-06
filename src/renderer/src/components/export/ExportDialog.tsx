import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, ChevronRight, Download, FileJson, FileText, MessageSquarePlus, PackageOpen, Printer, XCircle } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { addReviewNotes } from '../../store/ops'
import { buildExport, serializeExport, type ExportProblem } from '@shared/export/build'
import { exportMedia } from '@shared/export/media'
import { countProject, formatCount, readAloud } from '@shared/counts'
import { reviewFlows, reviewScriptHtml } from '@shared/reviewScript'
import { planReviewNotes, readReviewNotes } from '@shared/reviewNotes'
import { speakerOrder } from '@shared/quickEntry'
import { downloadText } from '../../lib/playLog'
import { Select } from '../ui/fields'
import type { Project } from '@shared/schema'
import { cx } from '../../lib/cx'
import { basename, shortcut, suggestedFileName } from '../../lib/platform'
import { toast } from '../../lib/toast'
import { useProjectStore } from '../../store/projectStore'
import { useUi } from '../../store/ui'
import { Button } from '../ui/Button'
import { Toggle } from '../ui/fields'
import { Modal } from '../ui/Modal'

const PREFS_KEY = 'skein.exportPrefs.v1'

interface Prefs {
  compact: boolean
  includeSource: boolean
  /** Write the entities' images (media/) beside the export. */
  includeMedia: boolean
  /** Last export location per project id (this machine only). */
  lastPath: Record<string, string>
  /** Which export the dialog shows: game data, or a script to read and review. */
  kind?: 'game' | 'review'
  review?: { scope: 'all' | 'current'; lineIds: boolean; logic: boolean; notes: boolean }
}

function loadPrefs(): Prefs {
  try {
    return { compact: false, includeSource: true, includeMedia: true, lastPath: {}, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
  } catch {
    return { compact: false, includeSource: true, includeMedia: true, lastPath: {} }
  }
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {
    // Not persisted; harmless.
  }
}

export function ExportDialog() {
  const open = useUi((s) => s.exportOpen)
  const setOpen = useUi((s) => s.setExportOpen)
  const project = useProjectStore((s) => s.project)
  if (!project) return null
  return <ExportModal project={project} open={open} onClose={() => setOpen(false)} />
}

function ExportModal({ project, open, onClose }: { project: Project; open: boolean; onClose(): void }) {
  const [prefs, setPrefs] = useState(loadPrefs)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const focusNode = useProjectStore((s) => s.focusNode)
  const select = useProjectStore((s) => s.select)

  const update = (patch: Partial<Prefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch }
      savePrefs(next)
      return next
    })

  const { file, problems } = useMemo(() => buildExport(project, { includeSource: prefs.includeSource }), [project, prefs.includeSource])
  const text = useMemo(() => serializeExport(file, prefs.compact), [file, prefs.compact])
  const media = useMemo(() => exportMedia(project), [project])
  const mediaCount = Object.keys(media.files).length
  const withMedia = prefs.includeMedia && mediaCount > 0
  const errors = problems.filter((p) => p.level === 'error')
  const warnings = problems.filter((p) => p.level === 'warning')
  const nodes = Object.values(file.flows).reduce((n, f) => n + Object.keys(f.nodes).length, 0)
  const lastPath = prefs.lastPath[project.meta.id]

  if (prefs.kind === 'review') return <ReviewModal project={project} open={open} onClose={onClose} prefs={prefs} update={update} />

  const go = (p: ExportProblem) => {
    if (!p.at) return
    onClose()
    if (p.at.kind === 'node') focusNode(p.at.flowId, p.at.nodeId)
    else select({ kind: 'state', id: 'time' })
  }

  const doExport = async () => {
    if (errors.length) {
      const ok = await window.api.confirm({
        message: `Export with ${errors.length} error${errors.length === 1 ? '' : 's'}?`,
        detail: 'Broken conditions are exported as “always false” and broken actions as “no change”, so the game stays safe, but those parts won’t work as written.',
        confirmLabel: 'Export anyway',
        danger: true
      })
      if (!ok) return
    }
    const suggested = lastPath ?? suggestedFileName(project.meta.name).replace(/\.skein\.json$/, '.game.json')
    if (withMedia) {
      setBusy(true)
      const res = await window.api.exportWithMedia(basename(suggested), text, media.files)
      setBusy(false)
      if (!res) return
      if (!res.ok) return void toast.error('Export failed', res.error)
      toast.success('Exported with images', `${basename(res.path)} · ${mediaCount} image${mediaCount === 1 ? '' : 's'} · ${formatBytes(res.bytes)}`)
      return onClose()
    }
    const path = await window.api.exportDialog(suggested)
    if (!path) return
    setBusy(true)
    const res = await window.api.exportWrite(path, text)
    setBusy(false)
    if (!res.ok) return void toast.error('Export failed', res.error)
    update({ lastPath: { ...prefs.lastPath, [project.meta.id]: res.path } })
    toast.success('Exported for game engine', `${basename(res.path)} · ${formatBytes(res.bytes)}`)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export for game engine"
      icon={PackageOpen}
      subtitle={
        <>
          A clean JSON file for your game: no canvas positions, colours or notes; everything named by its technical name; every condition and action
          pre-compiled so the engine needs no parser. Format spec: <code className="text-fg">docs/EXPORT.md</code>.
        </>
      }
      footer={
        <>
          <span className="min-w-0 flex-1 truncate text-2xs text-faint" title={lastPath}>
            {lastPath ? `Last exported to ${lastPath}` : `Shortcut: ${shortcut('E')}`}
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={PackageOpen} onClick={() => void doExport()} disabled={busy}>
            {busy ? 'Exporting…' : 'Export…'}
          </Button>
        </>
      }
    >
        <KindSwitch kind="game" onChange={(kind) => update({ kind })} />
        <div className="grid grid-cols-5 gap-2">
          {(
            [
              ['Flows', Object.keys(file.flows).length],
              ['Nodes', nodes],
              ['Entities', Object.keys(file.entities).length],
              ['State items', Object.keys(file.state.variables).length + Object.keys(file.state.relationships).length],
              ['Rules', file.state.rules.length]
            ] as const
          ).map(([label, n]) => (
            <div key={label} className="rounded-lg bg-raised/50 px-2.5 py-2">
              <div className="text-sm font-semibold tabular-nums text-fg">{n}</div>
              <div className="text-2xs text-faint">{label}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-2.5 rounded-lg border border-line bg-bg/40 p-3">
          <OptionRow
            label="Include expression text"
            hint="Keep each condition’s and action’s original text beside its compiled form. Handy for debugging; turn off for a smaller file."
            checked={prefs.includeSource}
            onChange={(includeSource) => update({ includeSource })}
          />
          {mediaCount > 0 && (
            <OptionRow
              label={`Include media · ${mediaCount} image${mediaCount === 1 ? '' : 's'}`}
              hint={
                window.api.supportsFolders
                  ? 'Choose a folder: the export goes in it with a media/ folder of portraits and images beside it, at the paths the export names.'
                  : 'Downloads a .zip holding the export and a media/ folder of portraits and images, at the paths the export names.'
              }
              checked={prefs.includeMedia}
              onChange={(includeMedia) => update({ includeMedia })}
            />
          )}
          <OptionRow
            label="Compact"
            hint="No whitespace: smallest file. Leave off for readable, diff-friendly output."
            checked={prefs.compact}
            onChange={(compact) => update({ compact })}
          />
        </div>

        <AnimatePresence initial={false}>
          {problems.length > 0 && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div
                className={cx(
                  'mt-4 rounded-lg border p-3',
                  errors.length ? 'border-danger/40 bg-danger/[0.06]' : 'border-warn/40 bg-warn/[0.06]'
                )}
              >
                <p className={cx('mb-1.5 flex items-center gap-1.5 text-xs font-medium', errors.length ? 'text-danger' : 'text-warn')}>
                  {errors.length ? <XCircle size={13} /> : <AlertTriangle size={13} />}
                  {errors.length ? `${errors.length} error${errors.length === 1 ? '' : 's'}` : ''}
                  {errors.length && warnings.length ? ' · ' : ''}
                  {warnings.length ? `${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}
                </p>
                <ul className="max-h-36 space-y-1 overflow-y-auto">
                  {[...errors, ...warnings].map((p, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        disabled={!p.at}
                        onClick={() => go(p)}
                        className="flex w-full items-start gap-1.5 rounded px-1 py-0.5 text-left text-2xs leading-snug text-muted hover:bg-raised/60 hover:text-fg disabled:pointer-events-none"
                      >
                        <span className={p.level === 'error' ? 'text-danger' : 'text-warn'}>•</span>
                        <span className="flex-1">{p.message}</span>
                        {p.at && <ChevronRight size={11} className="mt-0.5 shrink-0 text-faint" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setPreview((v) => !v)}
          className="mt-4 flex items-center gap-1.5 text-xs text-muted hover:text-fg"
        >
          <motion.span animate={{ rotate: preview ? 90 : 0 }}>
            <ChevronRight size={13} />
          </motion.span>
          <FileJson size={13} /> Preview · {formatBytes(new TextEncoder().encode(text).length)}
        </button>
        <AnimatePresence initial={false}>
          {preview && (
            <motion.pre
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-2 max-h-72 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-[11px] leading-relaxed text-muted"
            >
              {text.length > 60_000 ? `${text.slice(0, 60_000)}\n… (${formatBytes(text.length - 60_000)} more)` : text}
            </motion.pre>
          )}
        </AnimatePresence>
    </Modal>
  )
}

function OptionRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-xs text-fg">{label}</p>
        <p className="text-2xs leading-snug text-faint">{hint}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  )
}

function formatBytes(n: number): string {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`
}

/** The two kinds of export, at the top of the dialog. */
function KindSwitch({ kind, onChange }: { kind: 'game' | 'review'; onChange(kind: 'game' | 'review'): void }) {
  const tab = (k: 'game' | 'review', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={kind === k}
      onClick={() => onChange(k)}
      className={cx('rounded-md px-3 py-1.5 text-xs font-medium transition-colors', kind === k ? 'bg-raised text-fg ring-1 ring-line' : 'text-muted hover:text-fg')}
    >
      {label}
    </button>
  )
  return (
    <div role="tablist" aria-label="What to export" className="mb-4 flex gap-1">
      {tab('game', 'For the game')}
      {tab('review', 'Script for review')}
    </div>
  )
}

const REVIEW_DEFAULTS = { scope: 'all' as const, lineIds: true, logic: false, notes: true }

/**
 * The review script: the story as one web page to read, print or annotate away
 * from Skein, with the word counts up front and a notes column.
 */
function ReviewModal({
  project,
  open,
  onClose,
  prefs,
  update
}: {
  project: Project
  open: boolean
  onClose(): void
  prefs: Prefs
  update(patch: Partial<Prefs>): void
}) {
  const review = { ...REVIEW_DEFAULTS, ...prefs.review }
  const set = (patch: Partial<typeof review>) => update({ review: { ...review, ...patch } })
  const [characterId, setCharacterId] = useState<string | null>(null)
  const activeDoc = useProjectStore((s) => s.activeDoc)
  const currentFlow = activeDoc?.kind === 'flow' && project.flows[activeDoc.id] ? project.flows[activeDoc.id] : null
  const scope = review.scope === 'current' && currentFlow ? 'current' : 'all'
  const flowIds = scope === 'current' && currentFlow ? [currentFlow.id] : reviewFlows(project).map((f) => f.id)
  const counts = countProject(project)
  const words = flowIds.reduce((n, id) => n + (counts.byFlow.get(id)?.words ?? 0), 0)
  const lines = flowIds.reduce((n, id) => n + (counts.byFlow.get(id)?.lines ?? 0), 0)
  const speakers = speakerOrder(project).filter((id) => counts.bySpeaker.has(id))
  const who = characterId && project.entities[characterId] ? characterId : null

  const html = (typedNotes: boolean) =>
    reviewScriptHtml(project, {
      flowIds,
      lineIds: review.lineIds,
      logic: review.logic,
      notes: review.notes,
      characterId: who,
      date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
      typedNotes
    })
  const fileName = () => {
    const base = project.meta.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Skein'
    const part = scope === 'current' && currentFlow ? ` - ${currentFlow.name.replace(/[\\/:*?"<>|]+/g, '-')}` : ''
    const actor = who ? ` - ${project.entities[who].name.replace(/[\\/:*?"<>|]+/g, '-')}` : ''
    return `${base}${part}${actor} review script.html`
  }
  const download = () => {
    downloadText(fileName(), html(true))
    toast.success('Review script downloaded', fileName())
  }
  const notesInput = useRef<HTMLInputElement>(null)
  const importNotes = async (file: File) => {
    const read = readReviewNotes(await file.text())
    if (!read.ok) return void toast.error('Couldn’t read those notes', read.error)
    const plan = planReviewNotes(project, read.notes)
    if (!plan.add.length) {
      return void toast.warn(
        'No new notes to add',
        plan.duplicates.length ? 'Every note in that file is already on its line.' : 'None of the notes match a line in this project.'
      )
    }
    const n = plan.add.length
    const skipped = [
      plan.duplicates.length ? `${plan.duplicates.length} already on their line` : '',
      plan.unmatched.length ? `${plan.unmatched.length} whose line isn’t in this project any more` : ''
    ].filter(Boolean)
    const missing = plan.unmatched
      .slice(0, 5)
      .map((u) => `• ${u.lineId || u.flow || 'a line'}: “${u.note.length > 60 ? `${u.note.slice(0, 60)}…` : u.note}”`)
      .join('\n')
    const ok = await window.api.confirm({
      message: `Add ${n} note${n === 1 ? '' : 's'} as comments?`,
      detail:
        `Each note becomes a comment on the line it was written beside, from “${author(file.name)}”.` +
        (skipped.length ? ` Skipping ${skipped.join(' and ')}.` : '') +
        (missing ? `\n\n${missing}${plan.unmatched.length > 5 ? '\n…' : ''}` : ''),
      confirmLabel: 'Add comments'
    })
    if (!ok) return
    const added = addReviewNotes(plan.add, author(file.name))
    toast.success(`Added ${added} comment${added === 1 ? '' : 's'}`, 'The canvas’s open comments button takes you to each one.')
    onClose()
  }
  const print = () => {
    const w = window.open('', '_blank')
    if (!w) return void toast.warn("Couldn't open the print view", 'Allow pop-ups for this site, then try again.')
    w.document.write(html(false))
    w.document.close()
    w.focus()
    w.print()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Script for review"
      icon={FileText}
      subtitle={
        <>
          The story as one page to read away from Skein: for a table read, an actor, an editor or a translator. Word counts up front, a column for notes, and
          nothing to install. Notes typed on the page download as a spreadsheet keyed by line ID.
        </>
      }
      footer={
        <>
          <span className="min-w-0 flex-1 truncate text-2xs text-faint">
            {formatCount(lines)} lines · {formatCount(words)} words · {readAloud(words)} read aloud
          </span>
          <Button variant="ghost" icon={MessageSquarePlus} onClick={() => notesInput.current?.click()}>
            Import notes…
          </Button>
          <input
            ref={notesInput}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void importNotes(f)
            }}
          />
          <Button variant="ghost" icon={Printer} onClick={print}>
            Print…
          </Button>
          <Button variant="primary" icon={Download} onClick={download}>
            Download (.html)
          </Button>
        </>
      }
    >
      <KindSwitch kind="review" onChange={(kind) => update({ kind })} />
      <div className="space-y-3 rounded-lg border border-line bg-bg/40 p-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-xs text-fg">Flows</span>
            <Select
              value={scope}
              options={[
                { value: 'all', label: `All flows (${Object.keys(project.flows).length})` },
                ...(currentFlow ? [{ value: 'current', label: `Just “${currentFlow.name}”` }] : [])
              ]}
              onChange={(v) => set({ scope: v as 'all' | 'current' })}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-fg">Pick out a character</span>
            <Select
              value={who ?? ''}
              options={[{ value: '', label: 'No one: everyone alike' }, ...speakers.map((id) => ({ value: id, label: project.entities[id].name }))]}
              onChange={(v) => setCharacterId(v || null)}
            />
          </label>
        </div>
        <OptionRow
          label="Line IDs"
          hint="Each line's ID beside it, so notes and recordings can point at the exact line."
          checked={review.lineIds}
          onChange={(lineIds) => set({ lineIds })}
        />
        <OptionRow
          label="Logic"
          hint="Requirements, effects and checks under the lines they belong to. Leave off for actors and editors."
          checked={review.logic}
          onChange={(logic) => set({ logic })}
        />
        <OptionRow
          label="Notes column"
          hint="A column beside the script: type in it on screen, or write in it on a printout."
          checked={review.notes}
          onChange={(notes) => set({ notes })}
        />
      </div>
    </Modal>
  )
}

/** Who imported notes are from: the file's name, tidied ("Heist review notes"). */
function author(fileName: string): string {
  return fileName.replace(/\.csv$/i, '').replace(/[_]+/g, ' ').trim() || 'Review notes'
}
