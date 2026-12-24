import { EllipsisVertical, FilePlus2, FolderOpen, House, MessageSquarePlus, PackageOpen, Redo2, Save, SaveAll, Undo2 } from 'lucide-react'
import { FEEDBACK_URL } from '../../lib/feedback'
import { closeProject, newProject, openProject, saveProject, saveProjectAs } from '../../lib/projectIO'
import { selectCanRedo, selectCanUndo, useDirty, useProjectStore } from '../../store/projectStore'
import { useUi } from '../../store/ui'
import { IconButton } from '../ui/IconButton'
import { MenuItem, Popover, usePopover } from '../ui/Popover'
import { SKEIN_VERSION } from '@shared/version'

/** The top bar on a phone: what's used all the time, and a menu for the rest. */
export function CompactTopBar() {
  const name = useProjectStore((s) => s.project?.meta.name ?? '')
  const saved = useProjectStore((s) => s.filePath !== null)
  const dirty = useDirty()
  const canUndo = useProjectStore(selectCanUndo)
  const canRedo = useProjectStore(selectCanRedo)
  const { undo, redo, select } = useProjectStore.getState()
  const menu = usePopover()
  const run = (fn: () => unknown) => () => {
    menu.close()
    void fn()
  }

  return (
    <header className="shrink-0 border-b border-line bg-panel pt-[env(safe-area-inset-top)]">
      <div className="flex h-12 items-center px-1">
        <IconButton icon={House} label="Back to the main menu" onClick={() => void closeProject()} />
        <button
          type="button"
          onClick={() => {
            select({ kind: 'project' })
            useUi.getState().setPane('details')
          }}
          className="flex min-w-0 flex-1 flex-col items-start rounded px-1.5 text-left"
        >
          <span className="w-full truncate text-sm font-semibold leading-tight text-fg">{name}</span>
          <span className={dirty ? 'text-2xs text-warn' : 'text-2xs text-faint'}>{!saved ? 'Not saved yet' : dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        </button>
        <IconButton icon={Undo2} label="Undo" disabled={!canUndo} onClick={undo} />
        <IconButton icon={Redo2} label="Redo" disabled={!canRedo} onClick={redo} />
        <IconButton icon={Save} label="Save" tone={dirty ? 'accent' : 'default'} onClick={() => void saveProject()} />
        <IconButton icon={EllipsisVertical} label="More" onClick={(e) => menu.open(e.currentTarget)} />
      </div>
      <Popover anchor={menu.anchor} onClose={menu.close} width={230} align="end">
        <MenuItem icon={<FilePlus2 size={16} />} label="New project" onClick={run(newProject)} />
        <MenuItem icon={<FolderOpen size={16} />} label="Open project…" onClick={run(() => openProject())} />
        <MenuItem icon={<SaveAll size={16} />} label="Save as…" onClick={run(saveProjectAs)} />
        <MenuItem icon={<PackageOpen size={16} />} label="Export for a game engine…" onClick={run(() => useUi.getState().setExportOpen(true))} />
        <div className="mx-1 my-1 h-px bg-line" />
        <MenuItem icon={<MessageSquarePlus size={16} />} label="Send feedback" hint="Opens GitHub in a new tab" onClick={run(() => window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer'))} />
        <p className="px-2 pb-1 pt-1.5 font-mono text-2xs text-faint">Skein {SKEIN_VERSION}</p>
      </Popover>
    </header>
  )
}
