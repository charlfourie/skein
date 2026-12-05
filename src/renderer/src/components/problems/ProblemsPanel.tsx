import { AlertTriangle, CheckCircle2, ChevronRight, Info, Trash2, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { collectProblems, IMAGES_GROUP, type Problem, type ProblemLevel } from '@shared/problems'
import { isFolderProjectPath } from '@shared/projectFiles'
import type { Project } from '@shared/schema'
import { cx } from '../../lib/cx'
import { usePlay } from '../../store/play'
import { useProjectStore } from '../../store/projectStore'
import { deleteUnusedMedia } from '../../store/ops'
import { useTests } from '../../store/tests'

/** Everything wrong in the project, grouped by where it is. Click one to go there. */
export function ProblemsPanel({ project }: { project: Project }) {
  const tests = useTests((s) => s.results)
  const problems = useProblems(project, tests)
  const [levels, setLevels] = useState<Record<ProblemLevel, boolean>>({ error: true, warning: true, info: true })
  const shown = problems.filter((p) => levels[p.level])
  const count = (level: ProblemLevel) => problems.filter((p) => p.level === level).length

  const groups = useMemo(() => {
    const map = new Map<string, Problem[]>()
    for (const p of shown) {
      const list = map.get(p.group)
      if (list) list.push(p)
      else map.set(p.group, [p])
    }
    return [...map.entries()]
  }, [shown])

  const chip = (level: ProblemLevel) => {
    const n = count(level)
    const word = { error: 'error', warning: 'warning', info: 'note' }[level]
    return (
      <button
        type="button"
        aria-pressed={levels[level]}
        onClick={() => setLevels({ ...levels, [level]: !levels[level] })}
        className={cx(
          'flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs transition-colors',
          !levels[level]
            ? 'border-line text-faint'
            : level === 'error'
              ? 'border-danger/50 bg-danger/10 text-danger'
              : level === 'warning'
                ? 'border-warn/50 bg-warn/10 text-warn'
                : 'border-line bg-raised text-muted'
        )}
      >
        <LevelIcon level={level} size={11} plain />
        {n} {word}
        {n === 1 ? '' : 's'}
      </button>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex gap-1 px-2 pb-2">
        {chip('error')}
        {chip('warning')}
        {count('info') > 0 && chip('info')}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-4">
        {problems.length === 0 ? (
          <p className="flex items-center gap-1.5 px-2 text-2xs text-ok">
            <CheckCircle2 size={12} /> No problems. Every flow, rule and test checks out.
          </p>
        ) : (
          groups.map(([group, list]) => <Group key={group} title={group} problems={list} />)
        )}
      </div>
    </div>
  )
}

function Group({ title, problems }: { title: string; problems: Problem[] }) {
  const [open, setOpen] = useState(true)
  const unused = title === IMAGES_GROUP && problems.some((p) => p.level === 'info' && p.place.kind === 'media')
  return (
    <div className="mt-1">
      <div className="group flex items-center gap-1">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-0.5 text-left text-2xs font-semibold text-muted hover:bg-raised/60">
          <ChevronRight size={12} className={cx('shrink-0 transition-transform', open && 'rotate-90')} />
          <span className="min-w-0 flex-1 truncate">{title}</span>
          <span className="tabular-nums text-faint">{problems.length}</span>
        </button>
        {unused && (
          <button
            type="button"
            onClick={() => void deleteUnusedMedia()}
            className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-2xs text-muted transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 size={11} /> Delete unused
          </button>
        )}
      </div>
      {open && (
        <ul>
          {problems.map((p, i) => (
            <li key={i}>
              <button type="button" onClick={() => goToProblem(p)} className="flex w-full items-start gap-1.5 rounded px-2 py-1 pl-5 text-left hover:bg-raised/60">
                <LevelIcon level={p.level} size={12} />
                <span className="min-w-0 flex-1">
                  {p.label && <span className="block truncate text-[10px] uppercase tracking-wider text-faint">{p.label}</span>}
                  <span className="block text-xs leading-snug text-muted">{p.message}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function LevelIcon({ level, size, plain }: { level: ProblemLevel; size: number; plain?: boolean }) {
  const cls = cx('shrink-0', !plain && 'mt-0.5')
  if (level === 'error') return <XCircle size={size} className={cx(cls, !plain && 'text-danger')} />
  if (level === 'warning') return <AlertTriangle size={size} className={cx(cls, !plain && 'text-warn')} />
  return <Info size={size} className={cx(cls, !plain && 'text-faint')} />
}

type Results = ReturnType<typeof useTests.getState>['results']
type Layout = 'folder' | 'file'
/** One list per project snapshot, test run and storage layout, shared by the panel and the status bar. */
const cache = new WeakMap<Project, { tests: Results; layout: Layout; problems: Problem[] }>()

/** How the open project keeps its images: as files in a folder, or inside one file. */
function useLayout(): Layout {
  const filePath = useProjectStore((s) => s.filePath)
  return (filePath ? isFolderProjectPath(filePath) : window.api.supportsFolders) ? 'folder' : 'file'
}

/** The project's problems, recomputed only when the project, the test results or the layout change. */
export function useProblems(project: Project, tests: Results): Problem[] {
  const layout = useLayout()
  const hit = cache.get(project)
  if (hit && hit.tests === tests && hit.layout === layout) return hit.problems
  const problems = collectProblems(project, { tests, layout })
  cache.set(project, { tests, layout, problems })
  return problems
}

/** Errors and warnings: what the badge and status bar count (notes are only listed). */
export function needsAttention(problems: Problem[]): Problem[] {
  return problems.filter((p) => p.level !== 'info')
}

export function goToProblem(p: Problem): void {
  const s = useProjectStore.getState()
  const place = p.place
  switch (place.kind) {
    case 'node':
      return s.focusNode(place.flowId, place.nodeId)
    case 'flow':
      return s.openDoc({ kind: 'flow', id: place.flowId })
    case 'test':
      s.openDoc({ kind: 'flow', id: place.flowId })
      return usePlay.getState().openFor(place.flowId, 'tests')
    case 'rule':
      return s.select({ kind: 'state', id: 'time' })
    case 'entity':
      return s.select({ kind: 'entity', id: place.entityId })
    case 'template':
      return s.select({ kind: 'template', id: place.templateId })
    case 'state':
      return s.select({ kind: 'state', id: place.doc })
    case 'media':
    case 'project':
      return s.select({ kind: 'project' })
  }
}
