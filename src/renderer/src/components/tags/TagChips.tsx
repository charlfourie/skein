import { Plus, Tag as TagIcon, X } from 'lucide-react'
import { useState } from 'react'
import type { Entity, Project } from '@shared/schema'
import { entityTags, tagsOf } from '@shared/tags'
import { addTag, toggleEntityTag } from '../../store/ops'
import { useProjectStore } from '../../store/projectStore'
import { useUi } from '../../store/ui'
import { Popover, usePopover } from '../ui/Popover'

/** An entity's tags as chips, with a picker to add one (or make a new tag on the spot). */
export function TagChips({ project, entity }: { project: Project; entity: Entity }) {
  const picker = usePopover()
  const [query, setQuery] = useState('')
  const on = entityTags(project, entity)
  const onIds = new Set(on.map((t) => t.id))
  const all = tagsOf(project)
  const q = query.trim().toLowerCase()
  const offered = all.filter((t) => !onIds.has(t.id) && (!q || t.name.toLowerCase().includes(q)))
  const exact = all.some((t) => t.name.toLowerCase() === q)
  const openTag = (id: string) => {
    useProjectStore.getState().select({ kind: 'state', id: 'tags' })
    useUi.getState().focusTag(id)
  }
  const close = () => {
    picker.close()
    setQuery('')
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {on.map((t) => (
        <span key={t.id} className="group flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs" style={{ borderColor: `${t.color}66`, background: `${t.color}1a` }}>
          <button type="button" onClick={() => openTag(t.id)} className="flex items-center gap-1 text-fg" title={t.description || `Open the tag ${t.name}`}>
            <span className="h-2 w-2 rounded-full" style={{ background: t.color }} />
            {t.name}
          </button>
          <button type="button" onClick={() => toggleEntityTag(entity.id, t.id, false)} aria-label={`Remove the tag ${t.name}`} className="text-faint hover:text-fg">
            <X size={11} />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={(e) => picker.open(e.currentTarget)}
        className="flex items-center gap-1 rounded-full border border-dashed border-line px-2 py-0.5 text-xs text-faint transition-colors hover:border-accent/50 hover:text-fg"
      >
        {on.length ? <Plus size={11} /> : <TagIcon size={11} />} {on.length ? 'Tag' : 'Add a tag'}
      </button>

      <Popover anchor={picker.anchor} onClose={close} width={230}>
        <div className="p-1">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              if (offered[0] && (exact || offered.length === 1)) toggleEntityTag(entity.id, offered[0].id, true)
              else if (q && !exact) addTag(query.trim(), entity.id)
              close()
            }}
            placeholder="Find or create a tag…"
            className="mb-1 h-7 w-full rounded-md border border-line bg-bg px-2 text-xs text-fg outline-none focus:border-accent/60"
          />
          <div className="max-h-60 overflow-y-auto">
            {offered.map((t) => (
              <button
                key={t.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  toggleEntityTag(entity.id, t.id, true)
                  close()
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-fg hover:bg-raised"
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.color }} />
                <span className="truncate">{t.name}</span>
              </button>
            ))}
            {q && !exact && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  addTag(query.trim(), entity.id)
                  close()
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-accent hover:bg-raised"
              >
                <Plus size={12} /> Create the tag “{query.trim()}”
              </button>
            )}
            {!q && offered.length === 0 && <p className="px-2 py-1.5 text-2xs text-faint">{all.length ? 'Every tag is on it already.' : 'No tags yet: type a name to make one.'}</p>}
          </div>
        </div>
      </Popover>
    </div>
  )
}
