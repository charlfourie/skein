import { motion } from 'framer-motion'
import { Download, MousePointer2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { TEMPLATE_COLORS } from '@shared/factory'
import { findEntityReferences, instancesOf } from '@shared/mutations'
import { templateShowsPortraits, entityPortrait } from '@shared/entityMedia'
import { countProject, countsCsv, formatCount, readAloud } from '@shared/counts'
import { downloadText } from '../../lib/playLog'
import { Avatar } from '../ui/Avatar'
import { VoicePicker } from '../ui/VoicePicker'
import { SCHEMA_VERSION, type Project } from '@shared/schema'
import { useIssuesFor } from '../../hooks/useIssues'
import { cx } from '../../lib/cx'
import { TEMPLATE_ICONS, templateIcon } from '../../lib/meta'
import { folderPath } from '../../lib/tree'
import { setFlowMaxLength } from '../../store/ops'
import { renameItem, setLinePrefix, setTimeEnabled, updateEntityTechnicalName, updateMeta, updateTemplate } from '../../store/ops'
import { timeEnabled } from '@shared/time'
import { cleanLinePrefix, defaultLinePrefix, hasLineId, lineIdOf, linePrefixOf } from '@shared/lineIds'
import { stateUsage } from '@shared/expr/usage'
import { useProjectStore, type Selection, type StateDocId } from '../../store/projectStore'
import { STATE_DOCS } from '../state/StateDocs'
import { FieldLabel, IssueList, NumberInput, TextArea, TextInput, Toggle } from '../ui/fields'
import { EdgeInspector, NodeInspector } from './NodeInspector'
import { ReadOnly } from '../ui/ReadOnly'
import { Languages } from './Languages'

export function Inspector() {
  const selection = useProjectStore((s) => s.selection)
  const key = selection ? (selection.kind === 'project' ? 'project' : `${selection.kind}:${selection.id}`) : 'none'

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex h-9 shrink-0 items-center justify-between px-3">
        <span className="text-2xs font-semibold uppercase tracking-wider text-faint">Inspector</span>
        {selection && <span className="text-2xs text-faint">{KIND_LABEL[selection.kind]}</span>}
      </div>
      <div className="relative flex-1 overflow-y-auto">
        {/* Fades in on a new selection. No exit animation: waiting for one to finish could
            leave the panel blank when the selection changes again mid-fade (add, then delete). */}
        <motion.div
          key={key}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.14 }}
          className="px-3 pb-6"
        >
          <InspectorBody selection={selection} />
        </motion.div>
      </div>
    </div>
  )
}

const KIND_LABEL: Record<NonNullable<Selection>['kind'], string> = {
  project: 'Project',
  folder: 'Folder',
  flow: 'Flow',
  template: 'Template',
  entity: 'Entity',
  node: 'Node',
  edge: 'Connection',
  state: 'State'
}

function InspectorBody({ selection }: { selection: Selection }) {
  const project = useProjectStore((s) => s.project)
  if (!selection || !project) return <Empty />
  switch (selection.kind) {
    case 'project':
      return <ProjectInspector project={project} />
    case 'folder':
      return <FolderInspector project={project} id={selection.id} />
    case 'flow':
      return <FlowInspector project={project} id={selection.id} />
    case 'template':
      return <TemplateInspector project={project} id={selection.id} />
    case 'entity':
      return <EntityInspector project={project} id={selection.id} />
    case 'node':
      return <NodeInspector project={project} flowId={selection.flowId} nodeId={selection.id} />
    case 'edge':
      return <EdgeInspector project={project} flowId={selection.flowId} edgeId={selection.id} />
    case 'state':
      return <StateInspector project={project} id={selection.id} />
  }
}

function Empty() {
  return (
    <div className="pt-16 text-center">
      <MousePointer2 size={22} strokeWidth={1.5} className="mx-auto text-faint" />
      <p className="mt-2 text-xs text-faint">Select something to see its properties.</p>
    </div>
  )
}

// ---------------------------------------------------------------------------

function ProjectInspector({ project }: { project: Project }) {
  const meta = project.meta
  return (
    <Fields>
      <FieldLabel label="Name">
        <TextInput value={meta.name} required onCommit={(name) => updateMeta({ name })} />
      </FieldLabel>
      <FieldLabel label="Description">
        <TextArea
          value={meta.description}
          placeholder="What is this project about?"
          onCommit={(description) => updateMeta({ description })}
        />
      </FieldLabel>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-fg">Story time</p>
          <p className="text-2xs leading-snug text-faint">
            {timeEnabled(project)
              ? 'Days, phases and a clock that lines and actions move on, and rules that run as time passes. Turn off to hide all of it.'
              : 'Off: nothing takes time and the editor leaves time out. Turn on for days, phases, a clock and rules.'}
          </p>
        </div>
        <Toggle checked={timeEnabled(project)} onChange={(on) => setTimeEnabled(on)} label="Story time" />
      </div>
      <Group title="Languages">
        <Languages project={project} />
      </Group>
      <Group title="Identity">
        <ReadOnly label="Project ID" value={meta.id} mono copyable />
        <ReadOnly label="Created" value={formatDate(meta.createdAt)} />
        <ReadOnly label="File format" value={`skein.project v${SCHEMA_VERSION}`} mono />
      </Group>
      <Group title="Contents">
        <Stats
          items={[
            ['Flows', Object.keys(project.flows).length],
            ['Folders', Object.keys(project.folders).length],
            ['Templates', Object.keys(project.templates).length],
            ['Entities', Object.keys(project.entities).length],
            ['World variables', Object.keys(project.state.variables).length],
            ['Relationships', Object.keys(project.state.relationships).length],
            ...(timeEnabled(project) ? ([['Rules', Object.keys(project.state.rules).length]] as Array<[string, number]>) : [])
          ]}
        />
      </Group>
      <WordCounts project={project} />
    </Fields>
  )
}

/** The first narration line (no speaker) in the project, for hearing the narration voice. */
function firstNarration(project: Project): string {
  for (const flow of Object.values(project.flows)) {
    for (const node of Object.values(flow.nodes)) {
      if (node.type === 'dialogue' && !(typeof node.data.speakerId === 'string' && project.entities[node.data.speakerId]) && typeof node.data.text === 'string' && node.data.text.trim())
        return node.data.text
    }
  }
  return ''
}

/** How much there is to write, read and record: totals, then each character's share. */
function WordCounts({ project }: { project: Project }) {
  const select = useProjectStore((s) => s.select)
  const counts = countProject(project)
  const t = counts.total
  if (t.lines === 0 && t.choices === 0) return null
  const speakers = [...counts.bySpeaker.entries()].sort((a, b) => b[1].words - a[1].words || (a[0] === null ? 1 : -1))
  const most = Math.max(1, ...speakers.map(([, c]) => c.words))
  return (
    <Group title="Words">
      <Stats
        items={[
          ['Lines', formatCount(t.lines)],
          ['Words in lines', formatCount(t.words)],
          ['Choice words', formatCount(t.choiceWords)],
          ['Read aloud', readAloud(t.words)]
        ]}
      />
      <p className="mt-1 text-2xs font-semibold uppercase tracking-wider text-faint">By character</p>
      <ul className="flex flex-col">
        {speakers.map(([id, c]) => {
          const entity = id ? project.entities[id] : undefined
          const template = entity ? project.templates[entity.templateId] : undefined
          return (
            <li key={id ?? 'narration'}>
              <button
                type="button"
                disabled={!entity}
                onClick={() => entity && select({ kind: 'entity', id: entity.id })}
                title={`${c.lines} line${c.lines === 1 ? '' : 's'} · ${c.words} words · ${readAloud(c.words)} aloud`}
                className="group flex w-full items-center gap-2 rounded px-1 py-1 text-left text-xs enabled:hover:bg-raised/60"
              >
                {entity ? (
                  <Avatar portrait={entityPortrait(project, entity.id)} size={16} icon={templateIcon(template?.icon)} color={template?.color} />
                ) : (
                  <span className="w-4 shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  <span className={cx('block truncate', entity ? 'text-fg' : 'italic text-muted')}>{entity?.name ?? 'Narration'}</span>
                  <span className="mt-0.5 block h-1 rounded-full bg-accent/60" style={{ width: `${Math.max(4, (c.words / most) * 100)}%` }} />
                </span>
                <span className="shrink-0 text-right tabular-nums text-2xs text-faint">
                  {formatCount(c.words)} words · {c.lines} {c.lines === 1 ? 'line' : 'lines'}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {counts.bySpeaker.has(null) && (
        <>
          <p className="mt-1 text-2xs font-semibold uppercase tracking-wider text-faint">Narration voice</p>
          <VoicePicker projectId={project.meta.id} characterId={null} sample={firstNarration(project) || project.meta.name} />
        </>
      )}
      <button
        type="button"
        onClick={() => downloadText(`${project.meta.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Skein'} word counts.csv`, countsCsv(project))}
        className="mt-1 flex items-center gap-1.5 self-start rounded px-1.5 py-1 text-2xs text-accent hover:bg-accent/10"
      >
        <Download size={12} /> Download counts (.csv)
      </button>
    </Group>
  )
}

function FolderInspector({ project, id }: { project: Project; id: string }) {
  const folder = project.folders[id]
  if (!folder) return <Empty />
  const location = folderPath(project, folder.parentId)
  return (
    <Fields>
      <FieldLabel label="Name">
        <TextInput value={folder.name} required onCommit={(name) => renameItem('folder', id, name)} />
      </FieldLabel>
      <Group title="Details">
        <ReadOnly label="Section" value={folder.section[0].toUpperCase() + folder.section.slice(1)} />
        <ReadOnly label="Location" value={location.length ? location.join(' / ') : '(top level)'} />
        <ReadOnly label="Folder ID" value={folder.id} mono copyable />
      </Group>
    </Fields>
  )
}

function FlowInspector({ project, id }: { project: Project; id: string }) {
  const flow = project.flows[id]
  const issues = useIssuesFor(id)
  if (!flow) return <Empty />
  const location = folderPath(project, flow.folderId)
  const flowCount = countProject(project).byFlow.get(id) ?? { lines: 0, words: 0, choices: 0, choiceWords: 0 }
  return (
    <Fields>
      <FieldLabel label="Name">
        <TextInput value={flow.name} required onCommit={(name) => renameItem('flow', id, name)} />
      </FieldLabel>
      <IssueList issues={issues} />
      <Group title="Details">
        <ReadOnly label="Location" value={['Flows', ...location].join(' / ')} />
        <ReadOnly label="Flow ID" value={flow.id} mono copyable />
      </Group>
      <Group title="Line IDs">
        <LinePrefix project={project} flowId={id} />
      </Group>
      <Group title="Character limit">
        <div className="flex items-center gap-2">
          <div className="w-24">
            <NumberInput value={flow.maxLength ?? null} placeholder="none" onCommit={(v) => setFlowMaxLength(id, v)} />
          </div>
          <p className="text-2xs leading-snug text-faint">
            The most characters a line or choice may have, for a text box in the game. Translations over it get a warning. A line can set
            its own.
          </p>
        </div>
      </Group>
      <Group title="Contents">
        <Stats
          items={[
            ['Nodes', Object.keys(flow.nodes).length],
            ['Connections', Object.keys(flow.edges).length],
            ['Lines', formatCount(flowCount.lines)],
            ['Words in lines', formatCount(flowCount.words)],
            ['Choice words', formatCount(flowCount.choiceWords)],
            ['Read aloud', readAloud(flowCount.words)]
          ]}
        />
      </Group>
    </Fields>
  )
}

function TemplateInspector({ project, id }: { project: Project; id: string }) {
  const template = project.templates[id]
  const issues = useIssuesFor(id)
  if (!template) return <Empty />
  const techIssues = issues.filter((i) => i.field === 'technicalName' && !i.propertyId)
  const instances = instancesOf(project, new Set([id])).length
  const location = folderPath(project, template.folderId)

  return (
    <Fields>
      <FieldLabel label="Name">
        <TextInput value={template.name} required onCommit={(name) => renameItem('template', id, name)} />
      </FieldLabel>
      <FieldLabel label="Technical name" hint="for scripts and export">
        <TextInput
          value={template.technicalName}
          mono
          invalid={techIssues.length > 0}
          onCommit={(technicalName) => updateTemplate(id, { technicalName })}
        />
        <IssueList issues={techIssues} />
      </FieldLabel>

      <div>
        <span className="mb-1.5 block text-xs text-muted">Colour</span>
        <div className="grid w-fit grid-cols-5 gap-2">
          {TEMPLATE_COLORS.map((c) => (
            <motion.button
              key={c}
              type="button"
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => updateTemplate(id, { color: c })}
              aria-label={`Colour ${c}`}
              className={cx(
                'h-6 w-6 rounded-full transition-shadow',
                template.color === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-panel' : 'ring-1 ring-black/30'
              )}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs text-muted">Icon</span>
        <div className="grid grid-cols-7 gap-1">
          {Object.entries(TEMPLATE_ICONS).map(([key, Icon]) => {
            const active = template.icon === key
            return (
              <motion.button
                key={key}
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => updateTemplate(id, { icon: key })}
                aria-label={`Icon ${key}`}
                title={key}
                className={cx(
                  'grid aspect-square place-items-center rounded-md transition-colors',
                  active ? 'bg-raised' : 'text-faint hover:bg-raised/60 hover:text-muted'
                )}
                style={active ? { color: template.color, boxShadow: `inset 0 0 0 1px ${template.color}66` } : undefined}
              >
                <Icon size={15} strokeWidth={1.7} />
              </motion.button>
            )
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-fg">Portraits on nodes</p>
          <p className="text-2xs text-faint">show each entity&apos;s portrait on its lines and in Play</p>
        </div>
        <Toggle
          checked={templateShowsPortraits(template)}
          onChange={(portraits) => updateTemplate(id, { portraits })}
          label="Portraits on nodes"
        />
      </div>

      <FieldLabel label="Description">
        <TextArea
          value={template.description}
          rows={3}
          placeholder="What does this template represent?"
          onCommit={(description) => updateTemplate(id, { description })}
        />
      </FieldLabel>

      <Group title="Details">
        <ReadOnly label="Location" value={['Templates', ...location].join(' / ')} />
        <ReadOnly label="Template ID" value={template.id} mono copyable />
      </Group>
      <Group title="Contents">
        <Stats
          items={[
            ['Properties', Object.keys(template.properties).length],
            ['Entities', instances]
          ]}
        />
      </Group>
    </Fields>
  )
}

function EntityInspector({ project, id }: { project: Project; id: string }) {
  const entity = project.entities[id]
  const issues = useIssuesFor(id)
  const select = useProjectStore((s) => s.select)
  if (!entity) return <Empty />
  const template = project.templates[entity.templateId]
  const TemplateIcon = templateIcon(template?.icon)
  const techIssues = issues.filter((i) => i.field === 'technicalName')
  const location = folderPath(project, entity.folderId)
  const links = findEntityReferences(project, id).length
  const overridden = Object.keys(entity.values).length
  const spoken = countProject(project).bySpeaker.get(id)

  return (
    <Fields>
      <FieldLabel label="Name">
        <TextInput value={entity.name} required onCommit={(name) => renameItem('entity', id, name)} />
      </FieldLabel>
      <FieldLabel label="Technical name" hint="for scripts and export">
        <TextInput
          value={entity.technicalName}
          mono
          invalid={techIssues.length > 0}
          onCommit={(technicalName) => updateEntityTechnicalName(id, technicalName)}
        />
        <IssueList issues={techIssues} />
      </FieldLabel>

      <div>
        <span className="mb-1 block text-xs text-muted">Template</span>
        {template ? (
          <button
            type="button"
            onClick={() => select({ kind: 'template', id: template.id })}
            className="flex w-full items-center gap-2 rounded-md border border-line bg-bg px-2 py-1.5 text-left transition-colors hover:border-accent/50"
          >
            <TemplateIcon size={14} style={{ color: template.color }} />
            <span className="flex-1 truncate">{template.name}</span>
            <span className="text-2xs text-faint">open</span>
          </button>
        ) : (
          <p className="rounded-md border border-danger/40 px-2 py-1.5 text-xs text-danger">Missing template</p>
        )}
      </div>

      <Group title="Details">
        <ReadOnly label="Location" value={['Entities', ...location].join(' / ')} />
        <ReadOnly label="Entity ID" value={entity.id} mono copyable />
      </Group>
      <Group title="Contents">
        <Stats
          items={[
            ['Values set', overridden],
            ['Linked from', links],
            ...(spoken ? ([['Lines', formatCount(spoken.lines)], ['Words', formatCount(spoken.words)]] as Array<[string, string]>) : [])
          ]}
        />
      </Group>
    </Fields>
  )
}

function StateInspector({ project, id }: { project: Project; id: StateDocId }) {
  const usage = stateUsage(project)
  const meta = STATE_DOCS[id]
  const Icon = meta.icon
  const time = project.state.time
  const start = time.startPhaseId ? time.phases[time.startPhaseId]?.label : undefined
  const unused =
    id === 'world'
      ? Object.values(project.state.variables).filter((v) => !usage.count.get(v.id)).length
      : id === 'relationships'
        ? Object.values(project.state.relationships).filter((r) => !usage.count.get(r.id)).length
        : 0
  return (
    <Fields>
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: `${meta.color}22`, color: meta.color }}>
          <Icon size={16} />
        </span>
        <p className="font-medium text-fg">{meta.title}</p>
      </div>
      <p className="text-xs leading-relaxed text-muted">{meta.blurb}</p>
      {id === 'languages' && (
        <Group title="Languages">
          <Languages project={project} />
        </Group>
      )}
      {id === 'world' && (
        <Group title="Contents">
          <Stats items={[['Variables', Object.keys(project.state.variables).length], ['Unused', unused]]} />
        </Group>
      )}
      {id === 'relationships' && (
        <Group title="Contents">
          <Stats items={[['Relationships', Object.keys(project.state.relationships).length], ['Unused', unused]]} />
        </Group>
      )}
      {id === 'time' && (
        <Group title="Contents">
          <Stats items={[['Phases', Object.keys(time.phases).length], ['Rules', Object.keys(project.state.rules).length]]} />
          <ReadOnly label="Game starts" value={`Day ${time.startDay}${start ? `, ${start}` : ''}`} />
        </Group>
      )}
      {id === 'tags' ? (
        <Group title="Contents">
          <Stats
            items={[
              ['Tags', Object.keys(project.tags ?? {}).length],
              ['Tagged entities', Object.values(project.entities).filter((e) => e.tagIds?.length).length]
            ]}
          />
          <p className="text-xs leading-relaxed text-muted">
            Add a tag from any entity’s sheet. The funnel next to a tag in the explorer shows only the entities that carry it.
          </p>
        </Group>
      ) : id === 'languages' ? null : (
        <Group title="Character state">
          <p className="text-xs leading-relaxed text-muted">
            Per-character state (Mood, Health, Location) lives on templates: open a template, expand a property and switch on
            “Changes during play”. Each entity’s value is its starting state.
          </p>
        </Group>
      )}
    </Fields>
  )
}

// ---------------------------------------------------------------------------

function Fields({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 pt-1">{children}</div>
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-2xs font-semibold uppercase tracking-wider text-faint">{title}</h3>
      <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-bg/40 p-2.5">{children}</div>
    </section>
  )
}

/**
 * The start of this flow's line IDs. Changing it applies to new lines; existing
 * lines keep theirs (recordings and translations may already use them) unless
 * the designer chooses to rename them too.
 */
function LinePrefix({ project, flowId }: { project: Project; flowId: string }) {
  const flow = project.flows[flowId]
  const prefix = linePrefixOf(flow)
  const lines = Object.values(flow.nodes).filter(hasLineId)
  const other = lines.filter((n) => !lineIdOf(n)?.startsWith(`${prefix}_`)).length
  const rename = async () => {
    const ok = await window.api.confirm({
      message: `Rename ${other} line ID${other === 1 ? '' : 's'} to start with ${prefix}?`,
      detail: 'Recordings and translations that use the old IDs will need renaming too.',
      confirmLabel: 'Rename'
    })
    if (ok) setLinePrefix(flowId, flow.linePrefix ?? null, true)
  }
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel label="Prefix" hint={`new lines are ${prefix}_…`}>
        <TextInput
          value={flow.linePrefix ?? ''}
          mono
          placeholder={defaultLinePrefix(flow.name)}
          onCommit={(raw) => {
            const clean = cleanLinePrefix(raw)
            setLinePrefix(flowId, clean && clean !== defaultLinePrefix(flow.name) ? clean : null, false)
          }}
        />
      </FieldLabel>
      {other > 0 && (
        <p className="text-2xs leading-relaxed text-faint">
          {other} line{other === 1 ? '' : 's'} still use{other === 1 ? 's' : ''} another prefix.{' '}
          <button type="button" className="text-accent hover:underline" onClick={rename}>
            Rename {other === 1 ? 'it' : 'them'}
          </button>
        </p>
      )}
    </div>
  )
}

function Stats({ items }: { items: Array<[string, number | string]> }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {items.map(([label, n]) => (
        <div key={label} className="rounded-md bg-raised/50 px-2 py-1.5">
          <motion.div
            key={n}
            initial={{ y: -3, opacity: 0.4 }}
            animate={{ y: 0, opacity: 1 }}
            className="text-sm font-semibold tabular-nums text-fg"
          >
            {n}
          </motion.div>
          <div className="text-2xs text-faint">{label}</div>
        </div>
      ))}
    </div>
  )
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
