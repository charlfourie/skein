// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Charl Fourie. See runtimes/LICENSE.
/**
 * The game-engine export format ("skein.export", version 1).
 *
 * Designed to be read without Skein: no canvas data (positions, colours,
 * folders, notes), every reference by technical name, and every expression
 * pre-compiled to a small JSON tree so engines don't need a parser.
 * See docs/EXPORT.md for the full specification and run-time semantics.
 */

export const EXPORT_FORMAT = 'skein.export' as const
/** The newest format version this exporter writes. Each file carries the lowest version that can read it. */
export const EXPORT_VERSION = 5 as const

export type ExportValue = number | boolean | string | null

// --- Expressions ------------------------------------------------------------

/** A piece of state. `entity: "$self"` means the entity a rule is running for. */
export type StatePath =
  | { get: 'var'; var: string } // "World.StormRaging"
  | { get: 'prop'; entity: string; prop: string } // Keeper.Mood
  | { get: 'rel'; rel: string; from: string; to: string } // Character->Character.Trust, Keeper → Stranger
  /** hour / minute (v3): the time of day, 0–23 and 0–59. */
  | { get: 'time'; field: 'day' | 'phase' | 'hour' | 'minute' }
  /** v2: how many times the story has entered this node (only nodes with `count: true` are counted). */
  | { get: 'visit'; node: string }

export type ExprNode =
  | { lit: ExportValue }
  | StatePath
  | { not: ExprNode }
  | { neg: ExprNode }
  /** v2: true `chance` percent of the time. */
  | { chance: number }
  /** v2: a whole number from roll[0] to roll[1], inclusive. */
  | { roll: [number, number] }
  | {
      op: 'and' | 'or' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'phase<' | 'phase<=' | 'phase>' | 'phase>=' | '+' | '-' | '*' | '/'
      a: ExprNode
      b: ExprNode
    }

export type Statement =
  | { set: StatePath; op: '=' | '+=' | '-='; value: ExprNode }
  | { advance: number }
  /** `stay` (v2): do nothing if already in that phase, instead of moving a whole day. */
  | { advanceTo: string; stay?: true }
  /** v3: let this many minutes pass (rolling into the next phase, and its rules, as needed). */
  | { pass: number }

/** A compiled condition, plus (optionally) its source text for debugging. */
export interface ExportCondition {
  expr: ExprNode
  source?: string
}

/**
 * v5: one choice offered by a line or hub (its connection in Skein). Offered only while
 * its target is available and its own `requires` holds ("only once" is a `requires` of
 * `visit == 0` on the choice's `id`, with `count` so picking it adds one).
 */
export interface ExportChoice {
  /** The connection's id. Visits to it are counted by this id (`{ "get": "visit", "node": id }`). */
  id: string
  /** What the menu shows, instead of the target's text. Placeholders as in a line's text, filled from `vars`. */
  text?: string
  /** The ID of `text`, for voice-over and translation. */
  line?: string
  vars?: Record<string, ExprNode>
  requires?: ExportCondition
  /** Count each time this choice is taken. */
  count?: true
}

export interface ExportEffects {
  do: Statement[]
  source?: string
}

// --- Definitions ------------------------------------------------------------

export type ExportType = 'text' | 'number' | 'boolean' | 'enum' | 'entity' | 'color'

export interface ExportDef {
  type: ExportType
  default: ExportValue
  /** enum: option technical names, in order. */
  options?: string[]
  /** enum: display labels, parallel to `options`. */
  labels?: string[]
  /** entity: restrict to this template. */
  template?: string
  min?: number
  max?: number
  integer?: true
}

export interface ExportTemplate {
  id: string
  name: string
  properties: Record<string, ExportDef & { state?: true }>
}

export interface ExportEntity {
  id: string
  name: string
  template: string
  /** Every property, defaults applied. Enums as option names, links as entity names. */
  values: Record<string, ExportValue>
  /** Its tags, by technical name ("Treasure"), in the project's tag order. Optional extra: older runtimes ignore it. */
  tags?: string[]
  /** Its portrait, as a path relative to the export ("media/pip-smiling.3f9a2c71.webp"). Optional extra. */
  portrait?: string
  /** More images (concept art, references), in order. Optional extra. */
  images?: ExportImage[]
}

/** An image belonging to an entity: a path relative to the export, and the name it has in Skein. */
export interface ExportImage {
  file: string
  name: string
}

export interface ExportRelationship extends ExportDef {
  name: string
  from: string
  to: string
  /** Starting values that differ from `default`: from entity → to entity → value. */
  values: Record<string, Record<string, ExportValue>>
}

export interface ExportRule {
  id: string
  name: string
  trigger: 'phase' | 'day'
  /** trigger "phase": the phase that triggers it, or null for every phase. */
  phase: string | null
  /** Run once per entity of this template, with "$self" bound to each. */
  forEach: string | null
  /** v2: only run while this flow is being played (its id). Absent or null: always. */
  flow?: string | null
  when?: ExportCondition
  effects: ExportEffects
}

// --- Flows -------------------------------------------------------------------

interface NodeBase {
  id: string
  start?: true
  end?: true
  /** The node is only available while this holds. */
  requires?: ExportCondition
  /** Applied when the story enters the node. */
  effects?: ExportEffects
  /** v2: count how many times the story enters this node (read with { get: "visit" }). */
  count?: true
  /** v2: the node's tag in Skein (Seen.Tag / Visits.Tag), for engines that want to look it up. */
  tag?: string
  /** v3: minutes that pass when the story enters this node (its activity, or the time to speak a line). */
  takes?: number
  /** v3: the name of the node's activity, if it has one (for showing "Repair the radio · 2h"). */
  activity?: string
}

export type ExportNode =
  | (NodeBase & {
      type: 'dialogue'
      speaker: string | null
      /** The line as written. With `vars` (v4), `{Player.Coins}` placeholders are filled in when it plays; `{{` and `}}` are literal braces. */
      text: string
      menuText?: string
      next: string[]
      /** The line's ID, for voice-over and translation ("ORDER_3f9a2c"). Optional extra: older runtimes ignore it. */
      line?: string
      /** The choice text's ID ("ORDER_3f9a2c_M"), when the line has choice text. */
      menuLine?: string
      /** v4: the placeholders in `text` and `menuText`, by their source (`"Player.Coins"`). */
      vars?: Record<string, ExprNode>
      /** v5: what's specific to each choice, in the same order as `next` (null: nothing). */
      choices?: (ExportChoice | null)[]
    })
  | (NodeBase & { type: 'condition'; condition: ExportCondition | null; onTrue: string | null; onFalse: string | null })
  | (NodeBase & { type: 'instruction'; instruction: ExportEffects | null; next: string[] })
  /**
   * `ask` (v5): show the choices as a menu even when only one is left (a hub with several connections).
   * `fallback` (v5): where to go when none of its choices is available.
   */
  | (NodeBase & { type: 'hub'; label: string; /** The label's line ID (format 10), when it has a label. */ line?: string; next: string[]; ask?: true; fallback?: string; choices?: (ExportChoice | null)[] })
  /** `jumpFlow` (v2): continue at the start of another flow instead (a hand-off; `jumpTo` is then null). */
  | (NodeBase & { type: 'jump'; jumpTo: string | null; jumpFlow?: string })
  /** v2: play another flow from its start, then come back and continue with `next`. */
  | (NodeBase & { type: 'call'; flow: string | null; next: string[] })

export interface ExportFlow {
  id: string
  name: string
  /** Start nodes, top to bottom. */
  start: string[]
  nodes: Record<string, ExportNode>
}

export interface ExportFile {
  format: typeof EXPORT_FORMAT
  version: 1 | 2 | 3 | 4 | 5
  project: { id: string; name: string }
  templates: Record<string, ExportTemplate>
  entities: Record<string, ExportEntity>
  state: {
    /** `hud: true` marks a value the designer wants shown to the player (e.g. coins). */
    variables: Record<string, ExportDef & { hud?: true }>
    relationships: Record<string, ExportRelationship>
    time: {
      phases: string[]
      labels: string[]
      /** `minute` (v3): minutes into the starting phase. */
      start: { day: number; phase: string | null; minute?: number }
      /** Minutes in each phase, parallel to `phases` (absent in older files: 24 hours split evenly). */
      minutes?: number[]
      /** Minutes after midnight when the first phase begins (for the time of day). */
      dayStart?: number
    }
    rules: ExportRule[]
  }
  flows: Record<string, ExportFlow>
}
