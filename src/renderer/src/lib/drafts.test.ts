import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmptyProject } from '@shared/factory'
import type { Project } from '@shared/schema'
import { addNode, updateNodeData } from '../store/flowOps'
import { usePlay } from '../store/play'
import { selectDirty, useProjectStore } from '../store/projectStore'
import { useUi } from '../store/ui'
import { addDraft, dropDraft, flushDrafts, hasDrafts, hasUnsent, setUnsent, unsentText } from './drafts'
import { memoryBackend, startRecovery } from './recovery'

const s = () => useProjectStore.getState()
const flowId = () => Object.keys(s().project!.flows)[0]
const textOf = (project: Project | null, id: string) => project!.flows[flowId()].nodes[id].data.text

let node: string

/** What a field does while someone types in it: hold the text, and commit it when asked. */
function type(text: string, nodeId = node) {
  const draft = { commit: vi.fn(() => updateNodeData(flowId(), nodeId, { text })) }
  addDraft(draft)
  return draft
}

beforeEach(() => {
  s().loadProject(createEmptyProject('Drafts'), '/p/Drafts.skein/project.json')
  node = addNode(flowId(), 'dialogue', { x: 0, y: 0 })!
  s().select({ kind: 'node', flowId: flowId(), id: node })
  s().markSaved('/p/Drafts.skein/project.json', s().project!)
})

describe('text still being typed', () => {
  it.each([
    ['another selection', () => s().select({ kind: 'project' })],
    ['another page', () => s().openDoc({ kind: 'state', id: 'world' })],
    ['a jump to a node', () => s().focusNode(flowId(), node)],
    ['the export', () => useUi.getState().setExportOpen(true)],
    ['Play', () => usePlay.getState().openFor(flowId(), 'play')]
  ])('is in the project before %s', (_what, move) => {
    const field = type('typed')
    move()
    expect(textOf(s().project, node)).toBe('typed')
    expect(field.commit).toHaveBeenCalledTimes(1)
    expect(hasDrafts()).toBe(false)
    expect(selectDirty(s())).toBe(true)
  })

  it('is one undo step, and only when it changed something', () => {
    const steps = s().past.length
    type('typed')
    flushDrafts()
    type('typed')
    flushDrafts()
    expect(s().past.length).toBe(steps + 1)
  })

  it('commits once when committing itself moves the selection', () => {
    const draft = { commit: vi.fn(() => s().select({ kind: 'project' })) }
    addDraft(draft)
    flushDrafts()
    expect(draft.commit).toHaveBeenCalledTimes(1)
  })

  it('is left alone once its field took it back', () => {
    const field = type('typed')
    expect(dropDraft(field)).toBe(true)
    expect(dropDraft(field)).toBe(false)
    s().select({ kind: 'project' })
    expect(field.commit).not.toHaveBeenCalled()
  })

  it('is in the recovery copy made as the page goes away', async () => {
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    vi.stubGlobal('document', page)
    vi.stubGlobal('window', page)
    const backend = memoryBackend()
    const watcher = startRecovery(backend)
    try {
      type('typed')
      page.dispatchEvent(new Event('pagehide'))
      await watcher.flush()
      expect(textOf(backend.records.get(s().project!.meta.id)!.project, node)).toBe('typed')
    } finally {
      watcher.stop()
      vi.unstubAllGlobals()
    }
  })
})

describe('text still being typed, and the project file', () => {
  const written: Project[] = []
  const asked = vi.fn(async () => 'cancel' as const)

  async function files() {
    written.length = 0
    asked.mockClear()
    vi.stubGlobal('window', {
      api: {
        supportsFolders: true,
        writeProject: async (path: string, project: Project) => (written.push(project), { ok: true, path, bytes: 0 }),
        saveProjectDialog: async () => '/p/Other.skein/project.json',
        touchRecent: async () => undefined,
        confirmDiscard: asked
      }
    })
    return import('./projectIO')
  }

  it('is saved, and by Save As', async () => {
    const { saveProject, saveProjectAs } = await files()
    type('one')
    expect(await saveProject()).toBe(true)
    expect(textOf(written[0], node)).toBe('one')
    expect(selectDirty(s())).toBe(false)
    type('two')
    expect(await saveProjectAs()).toBe(true)
    expect(textOf(written[1], node)).toBe('two')
  })

  it('asks before closing, or opening something else', async () => {
    const { closeProject, newProject } = await files()
    type('typed')
    await closeProject()
    expect(asked).toHaveBeenCalledTimes(1)
    expect(textOf(s().project, node)).toBe('typed')
    s().markSaved('/p/Drafts.skein/project.json', s().project!)
    type('more')
    await newProject()
    expect(asked).toHaveBeenCalledTimes(2)
    expect(textOf(s().project, node)).toBe('more')
  })
})

describe('text waiting to be sent', () => {
  it('is kept until it is sent or cleared, and never committed', () => {
    setUnsent('comment:a', 'Half a comm')
    flushDrafts()
    expect(selectDirty(s())).toBe(false)
    expect(unsentText('comment:a')).toBe('Half a comm')
    expect(hasUnsent()).toBe(true)
    setUnsent('comment:a', '')
    expect(hasUnsent()).toBe(false)
  })
})
