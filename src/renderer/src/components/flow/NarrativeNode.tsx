import type { TranslationStatus } from '@shared/translations'
import { Handle, Position, useConnection, type Node, type NodeProps } from '@xyflow/react'
import { motion } from 'framer-motion'
import { AlertTriangle, Flag, Lock, MessageSquare, Play, Repeat, XCircle, Zap } from 'lucide-react'
import { memo } from 'react'
import { canConnect, dataString, INPUT_HANDLE, isEndNode, isKnownNodeType, isStartNode, outputHandles } from '@shared/nodes'
import type { FlowNode } from '@shared/schema'
import type { Issue } from '@shared/validate'
import { cx } from '../../lib/cx'
import { templateIcon } from '../../lib/meta'
import { GENERIC_META, NODE_META, useFlowContext } from './flowMeta'
import { usePlayMark } from '../../store/play'
import { openThreadCounts } from '@shared/comments'
import { ExprText } from '../defs/ExprText'
import { formatDuration, nodeTakes } from '@shared/time'
import { useProjectStore } from '../../store/projectStore'
import { usePrefs } from '../../store/prefs'
import type { Portrait } from '@shared/entityMedia'
import { Avatar } from '../ui/Avatar'

export interface NarrativeNodeData extends Record<string, unknown> {
  node: FlowNode
  speaker: { name: string; color: string; icon: string; portrait: Portrait | null } | null
  jumpTarget: string | null
  /** Jump hand-off or Play flow: the other flow. */
  otherFlow: { id: string; name: string } | null
  /** Time the story spends here. */
  takes: ReturnType<typeof nodeTakes>
  warn: boolean
  error: boolean
  loopJump: boolean
  /** Priority among several start nodes (1 = tried first), or null. */
  startRank: number | null
  /** This node is marked End: which ending it is, in reading order, out of how many. */
  ending: { number: number; of: number } | null
  issues: Issue[]
  /** Format 10: the line (or hub label) in the language being shown; null when showing the source. */
  translation: { text: string; status: TranslationStatus } | null
}

export type NarrativeRFNode = Node<NarrativeNodeData, 'narrative'>

type HandleState = 'idle' | 'valid' | 'snapped' | 'invalid'

/**
 * While a connection is being dragged, every node works out whether it could
 * accept it: valid handles glow (and swell when the line snaps to them),
 * nodes that can't take the connection fade back.
 *
 * The selector returns a string so the node re-renders only when the drag
 * state actually changes.
 */
function useConnectionState(): {
  fromNode: string
  fromHandle: string
  fromType: 'source' | 'target'
  toNode: string
  toHandle: string
} | null {
  const key = useConnection((c) =>
    c.inProgress
      ? [c.fromNode.id, c.fromHandle.id ?? '', c.fromHandle.type, c.toHandle?.nodeId ?? '', c.toHandle?.id ?? ''].join('\u0001')
      : ''
  )
  if (!key) return null
  const [fromNode, fromHandle, fromType, toNode, toHandle] = key.split('\u0001')
  return { fromNode, fromHandle, fromType: fromType as 'source' | 'target', toNode, toHandle }
}

export const NarrativeNode = memo(function NarrativeNode({ id, data, selected }: NodeProps<NarrativeRFNode>) {
  const { flow } = useFlowContext()
  const playMark = usePlayMark(flow.id, id)
  const openComments = openThreadCounts(flow).get(id) ?? 0
  const conn = useConnectionState()
  const node = data.node
  const baseMeta = isKnownNodeType(node.type) ? NODE_META[node.type] : GENERIC_META
  // Dialogue lines take on their speaker's template icon and colour.
  const meta = data.speaker ? { ...baseMeta, color: data.speaker.color } : baseMeta
  const Icon = data.speaker ? templateIcon(data.speaker.icon) : meta.icon
  const outputs = outputHandles(node.type)
  const showPortrait = usePrefs((s) => s.portraitsOnNodes) && Boolean(data.speaker?.portrait)

  let inputState: HandleState = 'idle'
  const outputState: Record<string, HandleState> = {}
  let dim = false
  if (conn && conn.fromNode !== id) {
    if (conn.fromType === 'source') {
      const ok = canConnect(flow, { source: conn.fromNode, sourceHandle: conn.fromHandle || null, target: id, targetHandle: INPUT_HANDLE }).ok
      inputState = ok ? (conn.toNode === id ? 'snapped' : 'valid') : 'invalid'
      dim = !ok
    } else {
      let any = false
      for (const h of outputs) {
        const ok = canConnect(flow, { source: id, sourceHandle: h, target: conn.fromNode, targetHandle: INPUT_HANDLE }).ok
        any ||= ok
        outputState[h] = ok ? (conn.toNode === id && conn.toHandle === h ? 'snapped' : 'valid') : 'invalid'
      }
      dim = !any
    }
  }

  const isStart = isStartNode(node)
  const isEnd = isEndNode(node)
  const compact = node.type === 'hub' || node.type === 'jump' || node.type === 'call'
  const tooltip = data.issues.map((i) => i.message).join('\n')

  return (
    <motion.div
      animate={{ opacity: dim ? 0.32 : 1, scale: inputState === 'snapped' ? 1.02 : 1 }}
      transition={{ duration: 0.15 }}
      className={cx(
        'group relative rounded-xl border bg-panel text-left shadow-[0_8px_24px_-14px_rgb(0_0_0/0.8)] transition-[border-color,box-shadow]',
        compact ? 'w-[200px]' : 'w-[260px]',
        selected ? 'border-accent shadow-[0_0_0_3px_rgb(var(--c-accent)/0.25)]' : 'border-line hover:border-faint/70',
        // Where the story begins and ends: a steady halo (pulses mean a problem, or where Play is).
        isStart ? 'sk-node-start' : isEnd && 'sk-node-end',
        playMark === 'current' && 'sk-play-current border-ok shadow-[0_0_0_3px_rgb(var(--c-ok)/0.35)]',
        playMark === 'visited' && !selected && 'border-ok/45',
        data.error ? 'sk-node-error' : data.warn && 'sk-node-warn'
      )}
    >
      <Handle type="target" position={Position.Top} id={INPUT_HANDLE} className={handleClass(inputState)} />

      {/* Header */}
      <div
        className="flex items-center gap-2 rounded-t-xl border-b px-3 py-1.5"
        style={{ borderColor: `${meta.color}33`, background: `linear-gradient(90deg, ${meta.color}1f, transparent)` }}
      >
        {showPortrait ? (
          <Avatar portrait={data.speaker!.portrait} size={20} className="-my-0.5" />
        ) : (
          <Icon size={13} style={{ color: meta.color }} className="shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate text-2xs font-semibold uppercase tracking-wider" style={{ color: meta.color }}>
          {header(node, data, meta.label)}
        </span>
        {dataString(node, 'tag') && (
          <span className="max-w-[90px] truncate font-mono text-[10px] text-faint" title={`Tag: Seen.${dataString(node, 'tag')} / Visits.${dataString(node, 'tag')}`}>
            #{dataString(node, 'tag')}
          </span>
        )}
        {isStart && (
          <span
            className="flex items-center gap-0.5 rounded bg-ok/15 px-1 py-px text-[10px] font-semibold text-ok"
            title={data.startRank ? `Start node, priority ${data.startRank}: the first start whose requirement holds is used` : 'Start node'}
          >
            <Play size={9} fill="currentColor" /> START{data.startRank ? ` ${data.startRank}` : ''}
          </span>
        )}
        {data.takes && (data.takes.source !== 'speech' || data.takes.minutes >= 1) && (
          <span
            className="shrink-0 rounded bg-loop/15 px-1 py-px text-[10px] font-semibold text-loop"
            title={data.takes.activity ? `${data.takes.activity}: takes ${formatDuration(data.takes.minutes)}` : `Takes ${formatDuration(data.takes.minutes)}`}
          >
            ◷ {formatDuration(data.takes.minutes)}
          </span>
        )}
        {node.data.once === true && (
          <span className="rounded bg-raised px-1 py-px text-[10px] font-semibold text-muted" title="Only once: not available again after the story has been here">
            1×
          </span>
        )}
        {openComments > 0 && (
          <span
            className="flex items-center gap-0.5 rounded bg-accent/15 px-1 py-px text-[10px] font-semibold text-accent"
            title={`${openComments} open comment thread${openComments === 1 ? '' : 's'}: select the node to read ${openComments === 1 ? 'it' : 'them'}`}
          >
            <MessageSquare size={9} /> {openComments}
          </span>
        )}
        {isEnd && (
          <span
            className="flex items-center gap-0.5 rounded bg-end/15 px-1 py-px text-[10px] font-semibold text-end"
            title={data.ending && data.ending.of > 1 ? `Ending ${data.ending.number} of ${data.ending.of} in this flow (numbered in reading order)` : 'End node'}
          >
            <Flag size={9} fill="currentColor" /> END{data.ending && data.ending.of > 1 ? ` ${data.ending.number}` : ''}
          </span>
        )}
        {data.loopJump && (
          <span title="This jump loops back" className="text-loop">
            <Repeat size={12} />
          </span>
        )}
        {(data.warn || data.error) && (
          <span title={tooltip} className={data.error ? 'text-danger' : 'text-warn'}>
            {data.error ? <XCircle size={13} /> : <AlertTriangle size={13} />}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="px-3 py-2">
        <Body node={node} data={data} />
        <StateLines node={node} />
      </div>

      {/* Outputs */}
      {outputs.length === 1 && (
        <Handle type="source" position={Position.Bottom} id={outputs[0]} className={handleClass(outputState[outputs[0]] ?? 'idle')} />
      )}
      {node.type === 'hub' && (
        <>
          <div className="flex justify-end px-2 pb-1 text-[10px] font-medium text-faint" title="When nothing's left: followed when none of the hub's choices is available">
            none left
          </div>
          <Handle type="source" position={Position.Bottom} id="out" style={{ left: '42%' }} className={handleClass(outputState.out ?? 'idle')} />
          <Handle
            type="source"
            position={Position.Bottom}
            id="fallback"
            title="When nothing's left: followed when none of the hub's choices is available"
            style={{ left: '84%' }}
            className={cx(handleClass(outputState.fallback ?? 'idle'), 'sk-handle--fallback')}
          />
        </>
      )}
      {node.type === 'condition' && (
        <>
          <div className="flex justify-between px-6 pb-1.5 text-[10px] font-semibold uppercase tracking-wider">
            <span className="text-ok/90">true</span>
            <span className="text-danger/90">false</span>
          </div>
          {outputs.map((h, i) => (
            <Handle
              key={h}
              type="source"
              position={Position.Bottom}
              id={h}
              style={{ left: i === 0 ? '28%' : '72%' }}
              className={cx(handleClass(outputState[h] ?? 'idle'), h === 'true' ? 'sk-handle--true' : 'sk-handle--false')}
            />
          ))}
        </>
      )}
    </motion.div>
  )
})

/** Requirements and effects, shown compactly under the node's content. */
function StateLines({ node }: { node: FlowNode }) {
  const requires = dataString(node, 'requires').trim()
  const effects = dataString(node, 'effects').trim()
  if (!requires && !effects) return null
  return (
    <div className="mt-2 space-y-0.5 border-t border-line/70 pt-1.5">
      {requires && (
        <p className="flex items-start gap-1 text-[11px] leading-snug text-muted" title={`Requires: ${requires}`}>
          <Lock size={10} className="mt-0.5 shrink-0 text-warn" />
          <code className="line-clamp-2 font-mono">
            <ExprText source={requires} />
          </code>
        </p>
      )}
      {effects && (
        <p className="flex items-start gap-1 text-[11px] leading-snug text-muted" title={`Effects:\n${effects}`}>
          <Zap size={10} className="mt-0.5 shrink-0 text-ok" />
          <code className="line-clamp-2 whitespace-pre-wrap font-mono">
            <ExprText source={effects} />
          </code>
        </p>
      )}
    </div>
  )
}

function handleClass(state: HandleState): string {
  return cx('sk-handle', state !== 'idle' && `sk-handle--${state}`)
}

function header(node: FlowNode, data: NarrativeNodeData, fallback: string): string {
  if (node.type === 'dialogue') return data.speaker?.name ?? 'Dialogue'
  if (node.type === 'hub') return data.translation?.text || dataString(node, 'label') || 'Hub'
  return fallback
}

const MARKS: Record<Exclude<TranslationStatus, 'final'>, { label: string; className: string }> = {
  missing: { label: 'Not translated', className: 'text-faint' },
  draft: { label: 'Draft', className: 'text-warn' },
  outdated: { label: 'Outdated', className: 'text-danger' }
}

/** Where a line's translation stands, on the canvas (final needs no mark). */
function TranslationMark({ status }: { status: Exclude<TranslationStatus, 'final'> }) {
  const m = MARKS[status]
  return <p className={cx('mt-1 text-[10px] font-semibold uppercase tracking-wider', m.className)}>{m.label}</p>
}

function Placeholder({ children }: { children: string }) {
  return <p className="text-xs italic text-faint">{children}</p>
}

function Body({ node, data }: { node: FlowNode; data: NarrativeNodeData }) {
  switch (node.type) {
    case 'dialogue': {
      const t = data.translation
      const text = t ? t.text : dataString(node, 'text')
      const menu = dataString(node, 'menuText')
      return (
        <div>
          {!data.speaker && <p className="mb-1 text-2xs text-faint">No speaker</p>}
          {text ? (
            <p
              className={cx('line-clamp-4 whitespace-pre-line text-[13px] leading-snug', t?.status === 'missing' ? 'italic text-faint' : 'text-fg')}
              title={t?.status === 'missing' ? 'Not translated yet: shown in the source language' : undefined}
            >
              {text}
            </p>
          ) : (
            <Placeholder>Empty line</Placeholder>
          )}
          {t && t.status !== 'final' && <TranslationMark status={t.status} />}
          {menu && (
            <p className="mt-1.5 truncate rounded bg-raised px-1.5 py-0.5 text-2xs text-muted" title="Choice text">
              ▸ {menu}
            </p>
          )}
        </div>
      )
    }
    case 'condition': {
      const expr = dataString(node, 'expression')
      return expr ? (
        <code className="line-clamp-3 block font-mono text-xs text-fg">
          <ExprText source={expr} />
        </code>
      ) : (
        <Placeholder>No expression</Placeholder>
      )
    }
    case 'instruction': {
      const script = dataString(node, 'script')
      return script ? (
        <code className="line-clamp-4 block whitespace-pre-wrap font-mono text-xs text-fg">
          <ExprText source={script} />
        </code>
      ) : (
        <Placeholder>No instruction</Placeholder>
      )
    }
    case 'hub':
      return <p className="text-2xs text-faint">Paths meet here</p>
    case 'jump':
      if (data.otherFlow) return <FlowLink flow={data.otherFlow} prefix="Continue in" />
      return data.jumpTarget ? (
        <p className="truncate text-xs text-fg">→ {data.jumpTarget}</p>
      ) : (
        <Placeholder>Pick a target in the inspector</Placeholder>
      )
    case 'call':
      return data.otherFlow ? <FlowLink flow={data.otherFlow} prefix="Play" suffix="then carry on" /> : <Placeholder>Pick a flow in the inspector</Placeholder>
    default:
      return <Placeholder>{`Unknown node type “${node.type}”`}</Placeholder>
  }
}

/** A link to another flow, from a hand-off jump or a Play flow node. Click opens that flow. */
function FlowLink({ flow, prefix, suffix }: { flow: { id: string; name: string }; prefix: string; suffix?: string }) {
  const openDoc = useProjectStore((s) => s.openDoc)
  return (
    <button
      type="button"
      className="nodrag block w-full min-w-0 text-left text-xs text-fg hover:underline"
      title={`Open “${flow.name}”`}
      onClick={(e) => {
        e.stopPropagation()
        openDoc({ kind: 'flow', id: flow.id })
      }}
    >
      <span className="text-faint">{prefix} </span>
      <span className="font-medium">{flow.name}</span>
      {suffix && <span className="text-faint">, {suffix}</span>}
    </button>
  )
}
