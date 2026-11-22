import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Project } from '@shared/schema'
import { taggedEntities, tagsOf } from '@shared/tags'
import { TECHNICAL_NAME_RE, toTechnicalName } from '@shared/technicalName'
import { useIssues } from '../../hooks/useIssues'
import { cx } from '../../lib/cx'
import { addTag, deleteTag, updateTag } from '../../store/ops'
import { useProjectStore } from '../../store/projectStore'
import { useUi } from '../../store/ui'
import { Button } from '../ui/Button'
import { ColorInput, IssueList, TextArea, TextInput } from '../ui/fields'
import { IconButton } from '../ui/IconButton'

/** Every tag: its name, technical name, colour and note, and the entities that carry it. */
export function TagsPage({ project }: { project: Project }) {
  const tags = tagsOf(project)
  const issues = useIssues()
  const select = useProjectStore((s) => s.select)
  const focus = useUi((s) => s.tagFocus)
  const cards = useRef(new Map<string, HTMLDivElement>())
  useEffect(() => {
    if (focus) cards.current.get(focus.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focus])

  return (
    <div>
      <div className="mb-2 mt-8 flex items-center justify-between">
        <h2 className="text-2xs font-semibold uppercase tracking-wider text-faint">Tags</h2>
        <Button variant="primary" icon={Plus} onClick={() => addTag()}>
          Add tag
        </Button>
      </div>
      {tags.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-6 py-8 text-center">
          <p className="text-sm font-medium text-muted">No tags yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-faint">
            Tags are labels you define once, such as Treasure or Shopkeeper, then put on any entity from its sheet. Filter the explorer by them, and
            games get them in the export.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {tags.map((t) => {
            const entities = taggedEntities(project, t.id)
            return (
              <div
                key={t.id}
                ref={(el) => {
                  if (el) cards.current.set(t.id, el)
                  else cards.current.delete(t.id)
                }}
                className={cx('rounded-xl border bg-panel p-3 transition-colors', focus?.id === t.id ? 'border-accent/60' : 'border-line')}
              >
                <div className="flex items-center gap-2">
                  <ColorInput value={t.color} onCommit={(color) => updateTag(t.id, { color })} />
                  <div className="min-w-0 flex-1">
                    <TextInput value={t.name} required placeholder="Tag name" onCommit={(name) => updateTag(t.id, { name })} />
                  </div>
                  <div className="w-40">
                    <TextInput
                      value={t.technicalName}
                      mono
                      placeholder="TechnicalName"
                      onCommit={(v) => updateTag(t.id, { technicalName: TECHNICAL_NAME_RE.test(v) ? v : toTechnicalName(v) })}
                    />
                  </div>
                  <IconButton size="sm" icon={Trash2} tone="danger" label={`Delete the tag ${t.name}${entities.length ? ` (on ${entities.length})` : ''}`} onClick={() => deleteTag(t.id)} />
                </div>
                <IssueList issues={issues.get(t.id) ?? []} />
                <div className="mt-2">
                  <TextArea value={t.description} rows={1} placeholder="What it means (optional)" onCommit={(description) => updateTag(t.id, { description })} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-2xs text-faint">{entities.length ? `On ${entities.length}:` : 'Not on any entity yet. Add it from an entity’s sheet.'}</span>
                  {entities.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => select({ kind: 'entity', id: e.id })}
                      className="rounded-md border border-line bg-bg px-2 py-0.5 text-xs text-fg transition-colors hover:border-accent/50 hover:text-accent"
                    >
                      {e.name}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
