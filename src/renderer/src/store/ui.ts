import { create } from 'zustand'
import { PSEUDO } from '@shared/localize'
import type { Position } from '@shared/schema'
import { flushDrafts } from '../lib/drafts'

export type LeftTab = 'explorer' | 'search' | 'problems'
/** On a phone, the one pane showing. (Wider screens show them side by side and ignore it.) */
export type Pane = 'explorer' | 'doc' | 'play' | 'details'
/** How a flow is shown: the node canvas, or read as a script. */
export type FlowView = 'canvas' | 'script'
/** Where the cursor goes for a new line: the inspector, or the script view. */
export type LineFocusTarget = 'inspector' | 'script'

/** A scene pasted as text, waiting in the preview before it becomes lines. */
export interface ScenePaste {
  flowId: string
  text: string
  /** Where the lines go on the canvas (flow coordinates). */
  at: { x: number; y: number } | Position
  /** A node the first line should follow. */
  after: string | null
}

/** Transient UI state shared across components (never saved). */
interface UiState {
  pane: Pane
  setPane(pane: Pane): void
  exportOpen: boolean
  setExportOpen(open: boolean): void
  /** Which view the left panel shows. */
  leftTab: LeftTab
  /** Bumped when something asks for the left panel (so a collapsed panel opens, and Search takes focus). */
  leftRequest: number
  showLeft(tab: LeftTab): void
  setLeftTab(tab: LeftTab): void
  shortcutsOpen: boolean
  setShortcutsOpen(open: boolean): void
  /** Asks the inspector to put the cursor in a node's line (quick line entry). */
  lineFocus: { nodeId: string; nonce: number; where: LineFocusTarget } | null
  focusLine(nodeId: string, where?: LineFocusTarget): void
  flowView: FlowView
  setFlowView(view: FlowView): void
  /** "Things to try", shown beside the canvas while a demo is open (null: not a demo, or dismissed). */
  tryList: { title: string; items: string[] } | null
  /** The tag to bring into view on the Tags page. */
  tagFocus: { id: string; nonce: number } | null
  focusTag(id: string): void
  /** Show only entities with this tag in the explorer (null: all). */
  tagFilter: string | null
  setTagFilter(id: string | null): void
  setTryList(list: { title: string; items: string[] } | null): void
  scenePaste: ScenePaste | null
  setScenePaste(paste: ScenePaste | null): void
  /** Asks the canvas to bring a node into view if it's off screen (keeping the zoom). */
  reveal: { nodeId: string; nonce: number } | null
  revealNode(nodeId: string): void
  /** The language the canvas, script view and inspector show (null: the source language). Format 10. */
  viewLanguage: string | null
  setViewLanguage(tag: string | null): void
}

export const useUi = create<UiState>((set) => ({
  pane: 'doc',
  setPane: (pane) => set({ pane }),
  exportOpen: false,
  setExportOpen: (exportOpen) => {
    if (exportOpen) flushDrafts()
    set({ exportOpen })
  },
  leftTab: 'explorer',
  leftRequest: 0,
  showLeft: (leftTab) => set((s) => ({ leftTab, leftRequest: s.leftRequest + 1, pane: 'explorer' })),
  setLeftTab: (leftTab) => set({ leftTab }),
  shortcutsOpen: false,
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  lineFocus: null,
  focusLine: (nodeId, where = 'inspector') => set((s) => ({ lineFocus: { nodeId, where, nonce: (s.lineFocus?.nonce ?? 0) + 1 }, pane: where === 'inspector' ? 'details' : 'doc' })),
  flowView: 'canvas',
  setFlowView: (flowView) => set({ flowView }),
  tryList: null,
  tagFocus: null,
  focusTag: (id) => set({ tagFocus: { id, nonce: Date.now() } }),
  tagFilter: null,
  setTagFilter: (tagFilter) => set({ tagFilter }),
  setTryList: (tryList) => set({ tryList }),
  scenePaste: null,
  setScenePaste: (scenePaste) => set({ scenePaste }),
  reveal: null,
  revealNode: (nodeId) => set((s) => ({ reveal: { nodeId, nonce: (s.reveal?.nonce ?? 0) + 1 } })),
  viewLanguage: null,
  setViewLanguage: (viewLanguage) => set({ viewLanguage })
}))

/** The language being shown, if the project still translates into it, or the pseudo-language (null: the source). */
export function useViewLanguage(project: { languages: { targets: string[] } } | null): string | null {
  const tag = useUi((s) => s.viewLanguage)
  return tag && (tag === PSEUDO || project?.languages.targets.includes(tag)) ? tag : null
}
