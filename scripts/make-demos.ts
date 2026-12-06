/**
 * Regenerates the demo projects bundled with Skein (shown on the Welcome screen).
 * Usage: npm run make:demos
 *
 *   coffee-order.skein.json  — simple: one flow, a choice, a condition, a loop
 *   museum-heist.skein.json  — complex: templates, items, state, time, rules,
 *                              relationships, three chained flows, several endings
 *   lantern-road.skein.json  — a gamebook: skills, dice, a shared Combat flow,
 *                              chapter hand-offs, Visits, frames, a translation
 */
import dagre from '@dagrejs/dagre'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import {
  createEmptyProject,
  createEntity,
  createFlow,
  createFolder,
  createPhase,
  createProperty,
  createRelationship,
  createRule,
  createStateVariable,
  createTemplate
} from '../src/shared/factory'
import { analyzeFlow } from '../src/shared/flowAnalysis'
import { newId } from '../src/shared/ids'
import { assignLineIds } from '../src/shared/lineIds'
import { attachImages } from '../src/shared/entityMedia'
import { createImageItem } from '../src/shared/media'
import type { Flow, Project, PropertyDef } from '../src/shared/schema'
import { parseRaw } from '../src/shared/parse'
import { serializeProject } from '../src/shared/serialize'
import { sourceHash } from '../src/shared/translations'

const OUT = 'src/renderer/src/demos'

/**
 * Ids come from a seeded generator, so regenerating a demo only changes what
 * actually changed (random ids would rewrite every line of both files).
 */
function seedIds(seed: number): void {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (t ^ (t >>> 14)) >>> 0
  }
  const hex = (n: number) => next().toString(16).padStart(8, '0').slice(0, n)
  Object.defineProperty(globalThis.crypto, 'randomUUID', {
    configurable: true,
    value: () => `${hex(8)}-${hex(4)}-4${hex(3)}-${((next() & 3) | 8).toString(16)}${hex(3)}-${hex(8)}${hex(4)}`
  })
}
const CREATED = '2026-01-01T00:00:00.000Z'

const prop = (name: string, type: PropertyDef['type'], order: number, extra: Partial<PropertyDef> = {}): PropertyDef => ({
  ...createProperty(newId(), name, name.replace(/[^A-Za-z0-9]/g, ''), type, order),
  ...extra
})
const options = (...labels: string[]) => {
  const out: NonNullable<PropertyDef['options']> = {}
  labels.forEach((label, order) => {
    const id = newId()
    out[id] = { id, label, order }
  })
  return out
}
const optionId = (p: PropertyDef, label: string) => Object.values(p.options ?? {}).find((o) => o.label === label)!.id

function variable(project: Project, ns: string, name: string, type: PropertyDef['type'], order: number, extra: Partial<PropertyDef>) {
  const v = { ...createStateVariable(newId(), ns, name, name.replace(/[^A-Za-z0-9]/g, ''), type, order), ...extra }
  project.state.variables[v.id] = v
}

/**
 * Minimal graph builder: `n` adds a node (unset fields are dropped), `e` connects two, `chain` connects several.
 * With `ordered`, connections are offered in the order they're made (stored, so layout can't reorder them).
 */
function builder(flow: Flow, ordered = false) {
  const counts = new Map<string, number>()
  const n = (type: string, data: Record<string, unknown>) => {
    const id = newId()
    const clean: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== null && v !== '' && v !== false) clean[k] = v
    flow.nodes[id] = { id, type, position: { x: 0, y: 0 }, data: clean }
    return id
  }
  const e = (source: string, target: string, sourceHandle = 'out') => {
    const id = newId()
    flow.edges[id] = { id, source, target, sourceHandle, targetHandle: 'in' }
    if (ordered) {
      const k = `${source}|${sourceHandle}`
      flow.edges[id].order = counts.get(k) ?? 0
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
  }
  const chain = (...ids: string[]) => ids.slice(1).forEach((id, i) => e(ids[i], id))
  return { n, e, chain }
}

/** Same approach as the editor's Auto-layout: dagre, top to bottom, loop edges left out. */
function layout(flow: Flow) {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'TB', nodesep: 56, ranksep: 80, marginx: 0, marginy: 0 })
  g.setDefaultEdgeLabel(() => ({}))
  const loops = analyzeFlow(flow).loopEdges
  for (const id of Object.keys(flow.nodes)) g.setNode(id, { width: 260, height: 130 })
  for (const edge of Object.values(flow.edges)) if (!loops.has(edge.id)) g.setEdge(edge.source, edge.target)
  dagre.layout(g)
  for (const id of Object.keys(flow.nodes)) {
    const p = g.node(id)
    flow.nodes[id].position = { x: Math.round((p.x - p.width / 2) / 8) * 8, y: Math.round((p.y - p.height / 2) / 8) * 8 }
  }
}

/**
 * Lay out a flow scene by scene: each scene on its own (as layout does), then
 * stacked top to bottom and centred, so frames drawn around them never overlap.
 */
function layoutScenes(flow: Flow, scenes: string[][], gap = 120) {
  const loops = analyzeFlow(flow).loopEdges
  let top = 0
  const boxes: Array<{ ids: string[]; width: number; height: number; pos: Map<string, { x: number; y: number }> }> = []
  for (const ids of scenes) {
    const inScene = new Set(ids)
    const g = new dagre.graphlib.Graph()
    g.setGraph({ rankdir: 'TB', nodesep: 56, ranksep: 80, marginx: 0, marginy: 0 })
    g.setDefaultEdgeLabel(() => ({}))
    for (const id of ids) g.setNode(id, { width: 260, height: 130 })
    for (const edge of Object.values(flow.edges)) if (!loops.has(edge.id) && inScene.has(edge.source) && inScene.has(edge.target)) g.setEdge(edge.source, edge.target)
    dagre.layout(g)
    const pos = new Map(ids.map((id) => [id, { x: g.node(id).x - 130, y: g.node(id).y - 65 }]))
    const xs = [...pos.values()].map((p) => p.x)
    const ys = [...pos.values()].map((p) => p.y)
    const minX = Math.min(...xs), minY = Math.min(...ys)
    for (const p of pos.values()) {
      p.x -= minX
      p.y -= minY
    }
    boxes.push({ ids, width: Math.max(...xs) - minX + 260, height: Math.max(...ys) - minY + 130, pos })
  }
  const widest = Math.max(...boxes.map((b) => b.width))
  for (const b of boxes) {
    const left = (widest - b.width) / 2
    for (const id of b.ids) {
      const p = b.pos.get(id)!
      flow.nodes[id].position = { x: Math.round((left + p.x) / 8) * 8, y: Math.round((top + p.y) / 8) * 8 }
    }
    top += b.height + gap
  }
}

/** Every line gets its line ID, as the editor gives them. */
function withLineIds(project: Project): Project {
  assignLineIds(project)
  return project
}

/**
 * The demos are written here with choice text on the line (`menuText`), as format 7 had it.
 * Load them as a format 7 file so the same migration every older project gets moves the
 * text onto the choices, and the demos ship in the current format.
 */
function asCurrentFormat(project: Project): Project {
  const r = parseRaw({ ...JSON.parse(serializeProject(project)), schemaVersion: 7 })
  if (!r.ok) throw new Error(r.error)
  return r.project
}

function newDemo(name: string, description: string): Project {
  const project = createEmptyProject(name)
  project.meta.description = description
  project.meta.createdAt = CREATED
  project.flows = {}
  project.languages = { source: 'en-US', targets: [] } // written in US English (Phase 11 adds a UK English translation)
  return project
}

// =============================================================================
// Demo 1 — The Coffee Order (simple)
// =============================================================================
/** Prices on the café menu, in coins. Also used by docs/DEMOS.md. */
export const COFFEE_PRICES = { flatWhite: 4, hotChocolate: 3, biscuit: 1, tip: 1, bigTip: 3 } as const

const coins = (n: number) => `${n} coin${n === 1 ? '' : 's'}`

function coffeeOrder(): Project {
  const p = COFFEE_PRICES
  const project = newDemo(
    'Demo · The Coffee Order',
    `A tiny branching conversation about spending coins. You start with 5 coins (shown at the top of the Play panel). Order anything on the menu: a condition checks you can pay, and if you can't, Pip tells you what it costs and how much you have, and you pick again. Water is always free. After each order Pip asks "anything else?" and the jump loops back to the menu. On the way out there's a tip jar, with the same check if you offer more than you have.`
  )
  project.state.time.enabled = false // the café needs no clock: shows a project with story time off
  const character = createTemplate(newId(), 'Character', 'Character', null, 0, '#818cf8', 'user')
  const bio = prop('Bio', 'longText', 0)
  character.properties[bio.id] = bio
  project.templates[character.id] = character

  const pip = createEntity(newId(), 'Pip the Barista', 'Pip', character.id, null, 0)
  pip.values = { [bio.id]: 'Runs the tiniest café in town. Takes foam art very seriously.' }
  const you = createEntity(newId(), 'You', 'You', character.id, null, 1)
  for (const ent of [pip, you]) project.entities[ent.id] = ent

  variable(project, 'Player', 'Coins', 'number', 0, {
    defaultValue: 5,
    min: 0,
    max: 20,
    integer: true,
    showInPlay: true,
    description: 'Money in your pocket. Shown at the top of the Play panel. Change the starting value to see what Pip says when you come up short.'
  } as Partial<PropertyDef>)
  variable(project, 'Player', 'Items Bought', 'number', 1, { defaultValue: 0, min: 0, integer: true, showInPlay: true, description: 'How many things you ordered.' } as Partial<PropertyDef>)

  const flow = createFlow(newId(), 'The Order', null, 0)
  const { n, e, chain } = builder(flow, true)
  const hello = n('dialogue', { isStart: true, speakerId: pip.id, text: 'Morning! What can I get you?', note: 'Start here. Open Play (the triangle in the toolbar) and watch Coins at the top of the panel.' })
  const menu = n('hub', { label: 'The menu', note: 'A hub with several outputs offers a choice. Everything is on offer whatever you can afford: the condition after each order checks the coins.' })
  const again = n('dialogue', {
    speakerId: pip.id,
    text: 'Anything else? You’ve got {Player.Coins} left.',
    tag: 'AnythingElse',
    note: 'Braces show a value in the line as it plays: {Player.Coins} becomes the coins you have now. Try it in Play.'
  })
  const loop = n('jump', { targetId: menu, note: 'A jump continues the flow somewhere else: here, back to the menu, so you can keep ordering until the coins run out.' })
  const retry = n('jump', { targetId: menu, note: 'Not enough coins: back to the menu to pick something else. Nothing was spent.' })

  /** The menu's choices: their text and settings live on the connection from the menu (set once the edges exist). */
  const menuChoices = new Map<string, { choiceText: string; requires?: string; once?: true }>()
  /**
   * What you say depends on whether it's your first order: "A flat white, please." first,
   * "And a flat white, please." once Pip has asked "Anything else?". Returns the node the menu leads to.
   */
  const say = (choiceText: string, first: string, more: string, extra: { requires?: string; once?: true } = {}) => {
    const which = n('condition', {
      expression: 'Seen.AnythingElse',
      note: 'Have you ordered already? Pip\'s "Anything else?" line is tagged AnythingElse, so after it you say "And…" (true); the first order is said plainly (false).'
    })
    const firstLine = n('dialogue', { speakerId: you.id, text: first })
    const moreLine = n('dialogue', { speakerId: you.id, text: more })
    e(which, moreLine, 'true')
    e(which, firstLine, 'false')
    menuChoices.set(which, { choiceText, ...extra })
    return { which, firstLine, moreLine }
  }

  /** A priced order: pick it, check the coins, then Pip serves it (and takes the coins) or says you're short. */
  const buy = (tag: string, menuText: string, text: string, moreText: string, price: number, reply: string, short: string) => {
    const { which: pick, firstLine, moreLine } = say(`${menuText} (${coins(price)})`, text, moreText, { requires: `not Seen.${tag}` })
    const check = n('condition', { expression: `Player.Coins >= ${price}`, note: `Can you pay ${coins(price)}? True serves it, false sends you back to the menu. Each order is offered until Pip has told you it's too dear: coins only go down, so asking again wouldn't change her answer (and Explore can see every path ends).` })
    const answer = n('dialogue', {
      speakerId: pip.id,
      text: reply,
      effects: `Player.Coins -= ${price}\nPlayer.ItemsBought += 1`,
      note: 'Effects spend the coins as the story passes through, so only once the check has passed.'
    })
    const tooDear = n('dialogue', { speakerId: pip.id, text: short, tag })
    chain(firstLine, check)
    chain(moreLine, check)
    e(check, answer, 'true')
    e(check, tooDear, 'false')
    chain(answer, again)
    chain(tooDear, retry)
    return pick
  }
  const flat = buy('FlatWhiteTooDear', 'A flat white', 'A flat white, please.', 'And a flat white, please.', p.flatWhite, 'One flat white, with a fern on top.', `A flat white's ${coins(p.flatWhite)}, and you've got {Player.Coins}. Something a bit cheaper?`)
  const cocoa = buy('CocoaTooDear', 'Hot chocolate', 'Hot chocolate. Extra marshmallows.', 'And a hot chocolate. Extra marshmallows.', p.hotChocolate, 'Marshmallow tower, coming right up.', `Hot chocolate's ${coins(p.hotChocolate)}. You've only got {Player.Coins}, love. Anything else take your fancy?`)
  const biscuit = buy('BiscuitTooDear', 'A ginger biscuit', 'One of those ginger biscuits, please.', 'And one of those ginger biscuits.', p.biscuit, 'Fresh from the jar. Lucky you.', "Biscuits are a coin each, and your pockets are empty. Water's free, though.")
  // Free, so you are never stuck with nothing to pick. Only once: after a glass it leaves the menu, so every path ends (Explore checks this).
  const waterSay = say('Just water (free)', 'Just water, thanks.', 'And a glass of water, thanks.', { once: true })
  const water = waterSay.which
  const waterYes = n('dialogue', { speakerId: pip.id, text: 'On the house!' })
  const done = n('dialogue', { speakerId: you.id, menuText: "That's everything", text: "That's everything, thanks." })

  // Leaving: the tip jar, only if you've a coin left.
  const canTip = n('condition', { expression: `Player.Coins >= ${p.tip}`, note: 'Conditions branch automatically: green is true, red is false.' })
  const tipAsk = n('dialogue', { speakerId: pip.id, text: 'There\'s a tip jar by the till, if you like.' })
  const jar = n('hub', { label: 'The tip jar', note: 'A hub of its own, so offering more than you have can come back here without Pip asking twice.' })
  const tip = n('dialogue', { speakerId: you.id, menuText: `Drop a coin in the jar (${coins(p.tip)})`, text: 'Here you go.', note: 'You only get here with a coin or more, so this one needs no check.' })
  const tipThanks = n('dialogue', { speakerId: pip.id, text: 'You\'re a star. Next foam fern is extra leafy.', effects: `Player.Coins -= ${p.tip}`, isEnd: true })
  const bigTip = n('dialogue', { speakerId: you.id, menuText: `Drop in a handful (${coins(p.bigTip)})`, text: 'Keep the change. All of it.', requires: 'not Seen.TipTooBig' })
  const canBigTip = n('condition', { expression: `Player.Coins >= ${p.bigTip}`, note: `Can you spare ${coins(p.bigTip)}? If not, Pip says so and you choose again.` })
  const bigThanks = n('dialogue', { speakerId: pip.id, text: 'Three whole coins? Free refills for life.', effects: `Player.Coins -= ${p.bigTip}`, isEnd: true })
  const bigShort = n('dialogue', { speakerId: pip.id, text: "That's sweet, but you've only got {Player.Coins}. A coin's plenty, honestly.", tag: 'TipTooBig' })
  const backToJar = n('jump', { targetId: jar, note: 'Back to the tip jar to choose again.' })
  const noTip = n('dialogue', { speakerId: you.id, menuText: 'Not today', text: 'Not today, sorry.' })
  const bye = n('dialogue', { speakerId: pip.id, text: 'Enjoy! See you tomorrow.', isEnd: true })
  const broke = n('dialogue', { speakerId: pip.id, text: 'Pockets empty? Come back tomorrow, I\'ll save you a biscuit.', isEnd: true })

  chain(hello, menu)
  for (const option of [flat, cocoa, biscuit, water, done]) e(menu, option)
  for (const edge of Object.values(flow.edges)) {
    const choice = edge.source === menu ? menuChoices.get(edge.target) : undefined
    if (choice) Object.assign(edge, choice)
  }
  chain(waterSay.firstLine, waterYes)
  chain(waterSay.moreLine, waterYes)
  chain(waterYes, again)
  chain(again, loop)
  chain(done, canTip)
  e(canTip, tipAsk, 'true')
  e(canTip, broke, 'false')
  chain(tipAsk, jar)
  for (const option of [tip, bigTip, noTip]) e(jar, option)
  chain(tip, tipThanks)
  chain(bigTip, canBigTip)
  e(canBigTip, bigThanks, 'true')
  e(canBigTip, bigShort, 'false')
  chain(bigShort, backToJar)
  chain(noTip, bye)
  layout(flow)
  project.flows[flow.id] = flow

  // Story tests: open the Play panel's Tests tab to see them. They re-run after every edit.
  const oneCoin = newId()
  project.scenarios = { [oneCoin]: { id: oneCoin, name: 'Only 1 coin', order: 0, setup: 'Player.Coins = 1' } }
  const t1 = newId()
  const t2 = newId()
  const t3 = newId()
  const t4 = newId()
  const t5 = newId()
  project.tests = {
    [t1]: {
      id: t1,
      name: 'A flat white, no tip',
      order: 0,
      flowId: flow.id,
      scenarioId: null,
      kind: 'play',
      route: [{ choose: flat }, { choose: done }, { choose: noTip }],
      stopsAt: bye,
      ends: true,
      checks: `Player.Coins == ${5 - p.flatWhite}\nPlayer.ItemsBought == 1`
    },
    [t2]: { id: t2, name: 'Every order ends, nothing is unreachable', order: 1, flowId: flow.id, scenarioId: null, kind: 'explore', allEnd: true, allReached: true, checks: 'Player.Coins >= 0' },
    [t3]: {
      id: t3,
      name: 'With 1 coin you can still tip',
      order: 2,
      flowId: flow.id,
      scenarioId: oneCoin,
      kind: 'explore',
      allEnd: true,
      reach: [tipThanks],
      checks: 'Player.ItemsBought <= 1'
    },
    [t4]: {
      id: t4,
      name: 'Too short for a flat white: Pip says so, nothing is spent',
      order: 3,
      flowId: flow.id,
      scenarioId: oneCoin,
      kind: 'play',
      route: [{ choose: flat }, { choose: biscuit }, { choose: done }],
      stopsAt: broke,
      ends: true,
      checks: 'Player.Coins == 0\nPlayer.ItemsBought == 1'
    },
    [t5]: {
      id: t5,
      name: 'Offering more tip than you have: back to the jar',
      order: 4,
      flowId: flow.id,
      scenarioId: null,
      kind: 'play',
      route: [{ choose: flat }, { choose: done }, { choose: bigTip }, { choose: tip }],
      stopsAt: tipThanks,
      ends: true,
      checks: 'Player.Coins == 0'
    }
  }
  return project
}

// =============================================================================
// Demo 2 — The Midnight Museum Heist (complex)
// =============================================================================
function museumHeist(): Project {
  const project = newDemo(
    'Demo · The Midnight Museum Heist',
    'A crew plans a heist to win back the Jade Monkey. Shows templates, items, character state, relationships, world variables, time phases with rules, requirements that hide used options or lock what you can’t afford, a coin budget shown in Play, loops, and five endings across three flows. Play 1 · The Plan, then 2 · The Heist, then 3 · The Getaway.'
  )
  const fCrew = newId(), fItems = newId(), fPlaces = newId(), fFlows = newId()
  project.folders[fFlows] = createFolder(fFlows, 'The Heist', 'flows', null, 0)
  project.folders[fCrew] = createFolder(fCrew, 'Characters', 'entities', null, 0)
  project.folders[fItems] = createFolder(fItems, 'Items', 'entities', null, 1)
  project.folders[fPlaces] = createFolder(fPlaces, 'Locations', 'entities', null, 2)

  // Templates
  const character = createTemplate(newId(), 'Character', 'Character', null, 0, '#818cf8', 'user')
  const role = prop('Role', 'enum', 0, { options: options('Crew', 'Client', 'Guard') })
  const specialty = prop('Specialty', 'text', 1)
  const nerve = prop('Nerve', 'number', 2, { min: 0, max: 5, integer: true, defaultValue: 3, mutable: true, description: 'Courage under pressure. Drops at dawn.' })
  const colour = prop('Dialogue Colour', 'color', 3, { defaultValue: '#e4e7ef' })
  for (const p of [role, specialty, nerve, colour]) character.properties[p.id] = p
  project.templates[character.id] = character

  const item = createTemplate(newId(), 'Item', 'Item', null, 1, '#fbbf24', 'gem')
  const itemDesc = prop('Description', 'longText', 0)
  const worth = prop('Value', 'number', 1, { min: 0 })
  for (const p of [itemDesc, worth]) item.properties[p.id] = p
  project.templates[item.id] = item

  const location = createTemplate(newId(), 'Location', 'Location', null, 2, '#34d399', 'map')
  const locDesc = prop('Description', 'longText', 0)
  location.properties[locDesc.id] = locDesc
  project.templates[location.id] = location

  // Entities
  let order = 0
  const person = (name: string, tech: string, r: string, spec: string, extra: Record<string, string | number> = {}) => {
    const ent = createEntity(newId(), name, tech, character.id, fCrew, order++)
    ent.values = { [role.id]: optionId(role, r), [specialty.id]: spec, ...extra }
    project.entities[ent.id] = ent
    return ent
  }
  const rook = person('Rook', 'Rook', 'Crew', 'The planner. That is you.')
  const juni = person('Juniper "Juni" Vale', 'Juni', 'Crew', 'Hacker. Can open anything with a keypad.', { [nerve.id]: 2, [colour.id]: '#2dd4bf' })
  const bruno = person('Bruno', 'Bruno', 'Crew', 'Driver. Gentle giant. Hates loud noises.', { [colour.id]: '#fb923c' })
  const vex = person('Madame Vex', 'Vex', 'Client', 'Collector of rare things. Wants the Jade Monkey back.', { [colour.id]: '#c084fc' })
  const gustav = person('Gustav', 'Gustav', 'Guard', 'Night guard. Owns a very nosy cat called Biscuit.', { [colour.id]: '#60a5fa' })

  const thing = (name: string, tech: string, desc: string, value: number) => {
    const ent = createEntity(newId(), name, tech, item.id, fItems, order++)
    ent.values = { [itemDesc.id]: desc, [worth.id]: value }
    project.entities[ent.id] = ent
  }
  thing('Museum Blueprints', 'Blueprints', 'Shows the air vent above the Grand Gallery.', 0)
  thing('Lockpick Set', 'Lockpicks', "Bruno's grandmother's. Do not lose them.", 15)
  thing('Cat Treats', 'CatTreats', 'Salmon flavour. Irresistible to cats.', 2)
  thing('The Jade Monkey', 'JadeMonkey', 'A small jade statue. Priceless, and slightly smug-looking.', 100000)

  const place = (name: string, tech: string, desc: string) => {
    const ent = createEntity(newId(), name, tech, location.id, fPlaces, order++)
    ent.values = { [locDesc.id]: desc }
    project.entities[ent.id] = ent
  }
  place('The Safehouse', 'Safehouse', 'A flat above a laundrette. Smells of fabric softener.')
  place('Museum Roof', 'MuseumRoof', 'Pigeons, skylights and a very good view.')
  place('The Grand Gallery', 'GrandGallery', 'Marble, moonlight, and one jade monkey on a plinth.')
  place('The Getaway Van', 'GetawayVan', 'Painted to look like a flower delivery.')

  // State
  variable(project, 'Heist', 'Alarm', 'number', 0, { defaultValue: 0, min: 0, max: 10, integer: true, showInPlay: true, description: 'How suspicious the museum is. At 3 or more, the sirens start.' } as Partial<PropertyDef>)
  variable(project, 'Heist', 'Has Blueprints', 'boolean', 1, { defaultValue: false })
  variable(project, 'Heist', 'Has Lockpicks', 'boolean', 2, { defaultValue: false })
  variable(project, 'Heist', 'Has Cat Treats', 'boolean', 3, { defaultValue: false })
  variable(project, 'Heist', 'Has Jade Monkey', 'boolean', 4, { defaultValue: false })
  variable(project, 'Player', 'Coins', 'number', 5, { defaultValue: 5, min: 0, integer: true, showInPlay: true, description: 'The crew budget. Shown at the top of the Play panel. You cannot afford everything: choose what matters.' } as Partial<PropertyDef>)

  const trust = {
    ...createRelationship(newId(), 'Trust', 'Trust', character.id, character.id, 'number', 0),
    min: -5,
    max: 5,
    integer: true,
    defaultValue: 0,
    description: 'How much one character trusts another. One-way.'
  }
  project.state.relationships[trust.id] = trust
  vex.relations = { [trust.id]: { [rook.id]: -1 } } // Vex has been burned before

  project.state.time.phases = {}
  const phase: Record<string, string> = {}
  ;['Evening', 'Night', 'Midnight', 'Dawn'].forEach((label, i) => {
    const id = newId()
    project.state.time.phases[id] = createPhase(id, label, label, i)
    phase[label] = id
  })
  project.state.time.startPhaseId = phase.Evening
  const patrol = createRule(newId(), 'The midnight patrol', 0)
  Object.assign(patrol, { phaseId: phase.Midnight, condition: 'Heist.Alarm > 0', effects: 'Heist.Alarm += 1' })
  const tired = createRule(newId(), 'Dawn wears everyone down', 1)
  Object.assign(tired, { phaseId: phase.Dawn, forEachTemplateId: character.id, effects: 'self.Nerve -= 1' })
  project.state.rules[patrol.id] = patrol
  project.state.rules[tired.id] = tired

  // --- Flow 1: The Plan ------------------------------------------------------
  const plan = createFlow(newId(), '1 · The Plan', fFlows, 0)
  {
    const { n, e, chain } = builder(plan)
    const start = n('dialogue', { isStart: true, speakerId: vex.id, text: 'The Jade Monkey was mine before the museum "found" it. Bring it back by dawn, and you never pay rent again.' })
    const promise = n('dialogue', { speakerId: rook.id, text: 'Leave it with us, Madame Vex.' })
    const hub = n('hub', { label: 'Get ready', note: 'Each option has a Requires, so it disappears once done. The jumps loop back here.' })
    const askJuni = n('dialogue', { speakerId: rook.id, menuText: 'Ask Juni for the blueprints', text: 'Juni, can you get us into the museum’s plans?', requires: 'not Heist.HasBlueprints' })
    const juniYes = n('dialogue', { speakerId: juni.id, text: 'Already done. There’s an air vent right above the Grand Gallery.', effects: 'Heist.HasBlueprints = true\nJuni->Rook.Trust += 1' })
    const coffee = n('dialogue', { speakerId: rook.id, menuText: 'Buy Juni a coffee (1 coin)', text: 'Flat white, extra shot. You’ve earned it.', requires: 'Juni->Rook.Trust < 2 and Player.Coins >= 1', effects: 'Player.Coins -= 1\nJuni->Rook.Trust += 1' })
    const coffeeYes = n('dialogue', { speakerId: juni.id, text: 'Okay. You’re officially my favourite criminal.' })
    const askBruno = n('dialogue', { speakerId: rook.id, menuText: 'Ask Bruno for lockpicks', text: 'Bruno, we’ll need your lockpicks.', requires: 'not Heist.HasLockpicks' })
    const brunoYes = n('dialogue', { speakerId: bruno.id, text: 'Grandma’s set. Bring them back, or she’ll find you. She always finds you.', effects: 'Heist.HasLockpicks = true' })
    const pep = n('dialogue', { speakerId: rook.id, menuText: 'Give Bruno a pep talk', text: 'Bruno. Best driver in the city. Tonight is going to be easy.', requires: 'Bruno.Nerve < 4' })
    const pepYes = n('dialogue', { speakerId: bruno.id, text: '…Yeah. Yeah! Easy!', effects: 'Bruno.Nerve += 1\nBruno->Rook.Trust += 1' })
    const shop = n('dialogue', { speakerId: rook.id, menuText: 'Buy cat treats (2 coins)', text: 'The guard has a cat, apparently. One packet of salmon treats, please.', requires: 'not Heist.HasCatTreats and Player.Coins >= 2', effects: 'Player.Coins -= 2\nHeist.HasCatTreats = true' })
    const ready = n('dialogue', { speakerId: rook.id, menuText: 'We’re ready. Let’s go.', text: 'Right. Everyone in the van.' })
    const check = n('condition', { expression: 'Heist.HasBlueprints and Heist.HasLockpicks', note: 'You need both the blueprints and the lockpicks to leave.' })
    const notYet = n('dialogue', { speakerId: juni.id, text: 'Without the blueprints and the lockpicks? Bold. Also no.' })
    const go = n('instruction', { script: 'advance to Night', note: 'Time moves only through advance.' })
    const end = n('dialogue', { speakerId: bruno.id, text: 'Seatbelts, everyone. Next stop: the museum roof.', isEnd: true, note: 'Continue with 2 · The Heist.' })
    const pair = (a: string, b: string) => {
      chain(a, b)
      return b
    }
    chain(start, promise, hub)
    for (const option of [askJuni, coffee, askBruno, pep, shop, ready]) e(hub, option)
    for (const tail of [pair(askJuni, juniYes), pair(coffee, coffeeYes), pair(askBruno, brunoYes), pair(pep, pepYes), shop]) {
      e(tail, n('jump', { targetId: hub }))
    }
    chain(ready, check)
    e(check, go, 'true')
    e(check, notYet, 'false')
    chain(go, end)
    e(notYet, n('jump', { targetId: hub }))
    layout(plan)
  }
  project.flows[plan.id] = plan

  // --- Flow 2: The Heist -----------------------------------------------------
  const heist = createFlow(newId(), '2 · The Heist', fFlows, 1)
  {
    const { n, e, chain } = builder(heist)
    const start = n('dialogue', { isStart: true, text: 'The museum roof. Pigeons. A skylight. Somewhere below, a cat is purring.', requires: 'Time.Phase is Night' })
    const vent = n('dialogue', { speakerId: juni.id, text: 'The vent’s exactly where the blueprints said. In we go.' })
    const gallery = n('dialogue', { text: 'The Grand Gallery. Gustav dozes in a chair. His cat, Biscuit, sits on the plinth beside the Jade Monkey, staring at you.' })
    const treats = n('dialogue', { speakerId: rook.id, menuText: 'Roll a cat treat across the floor', text: 'Here, Biscuit. Salmon. Your favourite.', requires: 'Heist.HasCatTreats', effects: 'Heist.HasCatTreats = false' })
    const treatsOk = n('dialogue', { text: 'Biscuit pounces on the treat and forgets you exist. Silent as a shadow.' })
    const sneak = n('dialogue', { speakerId: rook.id, menuText: 'Tiptoe past Biscuit', text: 'Easy… easy…' })
    const sneakBad = n('dialogue', { text: 'Biscuit yowls. Gustav snorts in his sleep. Somewhere, a light blinks red.', effects: 'Heist.Alarm += 2' })
    const talk = n('dialogue', { speakerId: rook.id, menuText: 'Wake Gustav and bluff', text: 'Evening! Pest control. We had reports of a… monkey.' })
    const bluff = n('condition', { expression: 'Juni->Rook.Trust >= 2', note: 'The bluff only works if Juni trusts you enough to play along. Buying her a coffee in The Plan helps.' })
    const bluffOk = n('dialogue', { speakerId: juni.id, text: 'Very dangerous monkey. We’ll take it from here, sir.' })
    const bluffOk2 = n('dialogue', { speakerId: gustav.id, text: 'Oh! Right. Mind Biscuit, she bites.', effects: 'Gustav->Rook.Trust += 1' })
    const bluffBad = n('dialogue', { speakerId: gustav.id, text: 'Pest control? At midnight? I’m calling my supervisor.', effects: 'Heist.Alarm += 3' })
    const bribe = n('dialogue', { speakerId: rook.id, menuText: 'Slip Gustav a bribe (4 coins)', text: 'Gustav. Wake up. Fancy a very long tea break?', requires: 'Player.Coins >= 4', effects: 'Player.Coins -= 4', note: 'Only offered with 4+ coins. With 5 to start, buying treats or coffee in The Plan makes this unaffordable.' })
    const bribeOk = n('dialogue', { speakerId: gustav.id, text: 'Tea break. Twenty minutes. I saw nothing. Biscuit saw nothing.', effects: 'Gustav->Rook.Trust += 1' })
    const grab = n('instruction', { script: 'Heist.HasJadeMonkey = true\nadvance to Midnight', note: 'Advancing to Midnight runs “The midnight patrol”: any alarm at all gets worse.' })
    const got = n('dialogue', { speakerId: rook.id, text: 'Got it. Everyone out. Now.', isEnd: true, note: 'Continue with 3 · The Getaway.' })
    chain(start, vent, gallery)
    e(gallery, treats)
    e(gallery, sneak)
    e(gallery, talk)
    e(gallery, bribe)
    chain(bribe, bribeOk, grab)
    chain(treats, treatsOk, grab)
    chain(sneak, sneakBad, grab)
    chain(talk, bluff)
    e(bluff, bluffOk, 'true')
    e(bluff, bluffBad, 'false')
    chain(bluffOk, bluffOk2, grab)
    chain(bluffBad, grab)
    chain(grab, got)
    layout(heist)
  }
  project.flows[heist.id] = heist

  // --- Flow 3: The Getaway ---------------------------------------------------
  const away = createFlow(newId(), '3 · The Getaway', fFlows, 2)
  {
    const { n, e, chain } = builder(away)
    const start = n('condition', { isStart: true, expression: 'Heist.Alarm >= 3', requires: 'Heist.HasJadeMonkey', note: 'Three or more alarm points and the sirens start.' })
    const sirens = n('dialogue', { speakerId: bruno.id, text: 'Sirens! Why is it always sirens?' })
    const chase = n('dialogue', { speakerId: juni.id, text: 'There’s a car wash on the corner. For a couple of coins they’ll hide us in the tunnel.' })
    const hide = n('dialogue', { speakerId: rook.id, menuText: 'Pay the car wash (2 coins)', text: 'Two coins. Deluxe wax, and take your time.', requires: 'Player.Coins >= 2', effects: 'Player.Coins -= 2\nadvance to Dawn', note: 'Only offered with 2+ coins: a guaranteed escape.' })
    const hidden = n('dialogue', { text: 'HIDDEN IN PLAIN SUDS. The police roar past the car wash. You stroll out at dawn, very clean, Jade Monkey in hand.', isEnd: true, note: 'Ending 5 of 5.' })
    const drive = n('dialogue', { speakerId: rook.id, menuText: 'Floor it, Bruno', text: 'No time. Floor it!' })
    const nerveCheck = n('condition', { expression: 'Bruno.Nerve >= 4', note: 'Bruno’s nerve decides the chase. A pep talk in The Plan helps.' })
    const escape = n('dialogue', { speakerId: bruno.id, text: 'Hold on to something! Left, right, through the car wash… and we’re clear!', effects: 'advance to Dawn' })
    const closeShave = n('dialogue', { text: 'CLOSE SHAVE. The van smells of soap and victory. You deliver the Jade Monkey at sunrise.', isEnd: true, note: 'Ending 1 of 5.' })
    const panic = n('dialogue', { speakerId: bruno.id, text: 'I can’t, I can’t, I CAN’T—', effects: 'Bruno.Nerve -= 1' })
    const caught = n('dialogue', { text: 'CAUGHT. The van stalls outside the museum. Biscuit watches from the window, deeply satisfied.', isEnd: true, note: 'Ending 2 of 5.' })
    const quiet = n('dialogue', { speakerId: juni.id, text: 'Not a single siren. We’re ghosts.', effects: 'advance to Dawn' })
    const vexMeet = n('dialogue', { speakerId: vex.id, text: 'The Jade Monkey. Hand it over, darling, and the rent is gone forever.' })
    const give = n('dialogue', { speakerId: rook.id, menuText: 'Hand it to Madame Vex', text: 'A deal’s a deal.', effects: 'Vex->Rook.Trust += 3\nPlayer.Coins += 50' })
    const clean = n('dialogue', { text: 'CLEAN GETAWAY. No rent, ever again. Bruno buys everyone pancakes.', isEnd: true, note: 'Ending 3 of 5.' })
    const giveBack = n('dialogue', { speakerId: rook.id, menuText: 'Return it to the museum', text: 'Actually… the museum is free on Sundays. Everyone should get to see it.', requires: 'Gustav->Rook.Trust >= 1', note: 'Only offered if Gustav fell for the bluff.' })
    const robin = n('dialogue', { text: 'ROBIN HOOD. The Jade Monkey is back on its plinth by Monday. Gustav swears he saw Biscuit wink.', isEnd: true, note: 'Ending 4 of 5.' })
    e(start, sirens, 'true')
    e(start, quiet, 'false')
    chain(sirens, chase)
    e(chase, hide)
    e(chase, drive)
    chain(hide, hidden)
    chain(drive, nerveCheck)
    e(nerveCheck, escape, 'true')
    e(nerveCheck, panic, 'false')
    chain(escape, closeShave)
    chain(panic, caught)
    chain(quiet, vexMeet)
    e(vexMeet, give)
    e(vexMeet, giveBack)
    chain(give, clean)
    chain(giveBack, robin)
    layout(away)
  }
  project.flows[away.id] = away

  // Story tests: every path through the getaway ends, from a loud escape and a quiet one.
  const loud = newId()
  const quiet = newId()
  project.scenarios = {
    [loud]: { id: loud, name: 'Loud: alarm at 3', order: 0, setup: 'Heist.HasJadeMonkey = true\nHeist.Alarm = 3' },
    [quiet]: { id: quiet, name: 'Quiet: no alarm, Gustav fooled', order: 1, setup: 'Heist.HasJadeMonkey = true\nGustav->Rook.Trust = 1' }
  }
  const ending = (prefix: string) => Object.values(away.nodes).find((x) => String(x.data.text).startsWith(prefix))!.id
  const t1 = newId()
  const t2 = newId()
  project.tests = {
    [t1]: { id: t1, name: 'Sirens: every path ends, never below 0 coins', order: 0, flowId: away.id, scenarioId: loud, kind: 'explore', allEnd: true, checks: 'Player.Coins >= 0' },
    [t2]: { id: t2, name: 'Quiet: both endings are reachable', order: 1, flowId: away.id, scenarioId: quiet, kind: 'explore', allEnd: true, reach: [ending('CLEAN'), ending('ROBIN')].sort(), checks: 'Time.Phase is Dawn' }
  }
  return project
}

// =============================================================================
// Pictures: original art drawn for the demos (scripts/demo-art/*.svg, rendered to WebP)
// =============================================================================
const ART = 'scripts/demo-art'

interface Pictures {
  /** Entity technical name → its portrait and strip images: [art file, name in Skein]. */
  entities: Record<string, { portrait?: [string, string]; images?: Array<[string, string]> }>
  /** In the library but on no entity: shows up in Problems as a note (Delete unused). */
  unused?: Array<[string, string]>
}

// =============================================================================
// Demo 3 — The Lantern Road (a gamebook)
// =============================================================================
/**
 * An original gamebook in the spirit of the classic choose-your-path books:
 * numbered-section style scenes, skills chosen at the start, dice, a fight
 * written once and played from everywhere, chapters that hand off to each
 * other, and a UK English translation in progress.
 */
function lanternRoad(): Project {
  const project = newDemo(
    'Demo · The Lantern Road',
    'A short gamebook. Carry a warning through a haunted forest to Greyford Tower before dawn. Shows a skill chosen at the start, dice (a hit chance in every fight, a roll to wade the river), one Combat flow played from every fight with Play flow, chapters that hand off to the next, Visits counting how often you have been somewhere, frames grouping each scene, and a UK English translation part-way done. Play 1 · The Forest: the other chapters follow on their own.'
  )
  project.state.time.enabled = false // no clock: the road counts its own delays
  const fChapters = newId(), fShared = newId(), fPeople = newId(), fFoes = newId()
  project.folders[fChapters] = createFolder(fChapters, 'The Lantern Road', 'flows', null, 0)
  project.folders[fShared] = createFolder(fShared, 'Shared scenes', 'flows', null, 1)
  project.folders[fPeople] = createFolder(fPeople, 'Characters', 'entities', null, 0)
  project.folders[fFoes] = createFolder(fFoes, 'Foes', 'entities', null, 1)

  // Templates
  const character = createTemplate(newId(), 'Character', 'Character', null, 0, '#f59e0b', 'user')
  const bio = prop('Bio', 'longText', 0, { translatable: true, description: 'Shown in the game’s character list, so it is translated (see the Translatable switch).' })
  character.properties[bio.id] = bio
  project.templates[character.id] = character
  const foe = createTemplate(newId(), 'Foe', 'Foe', null, 1, '#a78bfa', 'skull')
  const hits = prop('Hits', 'number', 0, { min: 1, max: 5, integer: true, defaultValue: 1, description: 'How many blows it takes to drive it off.' })
  const lore = prop('Lore', 'longText', 1)
  for (const x of [hits, lore]) foe.properties[x.id] = x
  project.templates[foe.id] = foe

  let order = 0
  const person = (name: string, tech: string, text: string) => {
    const ent = createEntity(newId(), name, tech, character.id, fPeople, order++)
    ent.values = { [bio.id]: text }
    project.entities[ent.id] = ent
    return ent
  }
  const wren = person('Wren', 'Wren', 'A lantern-bearer of the Watch. Quick, stubborn, and not as brave as she looks. That is you.')
  const maren = person('Captain Maren', 'Maren', 'Captain of the Watch on the Lantern Road. Has not slept properly in eleven years.')
  const tamsin = person('Old Tamsin', 'Tamsin', 'Keeps the ferry at Greyford. Older than the ferry, and possibly the river.')
  const brannoc = person('Brannoc', 'Brannoc', 'Gatewarden of Greyford Tower. Sleeps in his armor, trusts nobody, and is usually right not to.')
  const monster = (name: string, tech: string, h: number, text: string) => {
    const ent = createEntity(newId(), name, tech, foe.id, fFoes, order++)
    ent.values = { [hits.id]: h, [lore.id]: text }
    project.entities[ent.id] = ent
  }
  monster('Thornwolf', 'Thornwolf', 1, 'A wolf grown through with briars. Hungry, but easily discouraged.')
  monster('Hollow Hound', 'HollowHound', 2, 'Smoke and teeth in the shape of a dog. It hates bright light.')

  // State
  variable(project, 'Scout', 'Endurance', 'number', 0, { defaultValue: 12, min: 0, max: 12, integer: true, showInPlay: true, description: 'Your strength. Fights, thorns and the river take it; rest and herbs give it back. At 0, your journey ends.' } as Partial<PropertyDef>)
  variable(project, 'Scout', 'Herbs', 'number', 1, { defaultValue: 0, min: 0, integer: true, showInPlay: true, description: 'Yarrow, for tea or for paying a ferrywoman.' } as Partial<PropertyDef>)
  variable(project, 'Scout', 'Has Letter', 'boolean', 2, { defaultValue: true, description: 'The Captain’s sealed letter. The river can take it.' })
  const skills = ['Tracking', 'Healing', 'Stealth', 'Sixth Sense', 'Swordcraft']
  skills.forEach((name, i) => variable(project, 'Skill', name, 'boolean', 10 + i, { defaultValue: false }))
  variable(project, 'Road', 'Delay', 'number', 20, { defaultValue: 0, min: 0, integer: true, showInPlay: true, description: 'Time lost on the way. At 2 or more, dawn beats you to the tower.' } as Partial<PropertyDef>)
  variable(project, 'Road', 'Footing', 'number', 21, { defaultValue: 0, min: 0, max: 6, integer: true, description: 'Your roll at the ford, 1 to 6.' } as Partial<PropertyDef>)
  variable(project, 'Combat', 'Foe', 'reference', 30, { defaultValue: null, referenceTemplateId: foe.id, description: 'Who you are fighting: set just before Play flow runs Combat.' } as Partial<PropertyDef>)
  variable(project, 'Combat', 'Foe Hits', 'number', 31, { defaultValue: 0, min: 0, integer: true, description: 'Blows still needed to drive the foe off.' } as Partial<PropertyDef>)

  /** Connect a menu to an option, with the choice's text and settings on the connection (format 8). */
  const option = (flow: Flow, source: string, target: string, choiceText: string, extra: { requires?: string; once?: true } = {}) => {
    const id = newId()
    const siblings = Object.values(flow.edges).filter((x) => x.source === source && (x.sourceHandle ?? 'out') === 'out').length
    flow.edges[id] = { id, source, target, sourceHandle: 'out', targetHandle: 'in', order: siblings, choiceText, ...extra }
  }
  /** Box nodes as a labelled scene, once they're laid out. */
  const frame = (flow: Flow, label: string, ids: string[], color: string) => {
    const nodes = ids.map((id) => flow.nodes[id])
    const x = Math.min(...nodes.map((n) => n.position.x)) - 32
    const y = Math.min(...nodes.map((n) => n.position.y)) - 56
    const right = Math.max(...nodes.map((n) => n.position.x)) + 260 + 32
    const bottom = Math.max(...nodes.map((n) => n.position.y)) + 130 + 32
    const id = newId()
    flow.frames = { ...flow.frames, [id]: { id, label, position: { x, y }, width: right - x, height: bottom - y, color } }
  }
  /** The nodes added to a flow since `from` (a count of its nodes), for framing a scene. */
  const since = (flow: Flow, from: number) => Object.keys(flow.nodes).slice(from)
  /** Nodes the story tests refer to. */
  const ref: Record<string, string> = {}
  const fight = (n: ReturnType<typeof builder>['n'], foeTech: string) =>
    n('instruction', { script: `Combat.Foe = ${foeTech}\nCombat.FoeHits = ${foeTech}.Hits`, note: 'Sets up the fight: who, and how many blows it takes. The Play flow node after this runs Combat, then comes back.' })

  // --- Shared: Combat --------------------------------------------------------
  const combat = createFlow(newId(), 'Combat', fShared, 0)
  {
    const { n, e, chain } = builder(combat, true)
    const start = n('dialogue', { isStart: true, text: 'The {Combat.Foe} blocks the road. Raise your lantern and steady your blade.', note: 'Written once, played from every fight with a Play flow node. Combat.Foe and Combat.FoeHits are set just before.' })
    const round = n('hub', { label: 'Each round', tag: 'CombatRound', note: 'Every pass through this hub is one round of the fight.' })
    const strike = n('condition', { expression: 'Skill.Swordcraft', note: 'Swordcraft gives better odds.' })
    const good = n('condition', { expression: 'chance(70)', note: 'Dice: true 70% of the time. Each visit rolls again. Explore weighs every outcome by its odds.' })
    const fair = n('condition', { expression: 'chance(50)', note: 'Without Swordcraft, a coin toss.' })
    const flare = n('dialogue', { text: 'You lift the lantern high. Light pours over the {Combat.Foe}, and it shrinks back, smoking.', tag: 'LanternFlare', effects: 'Combat.FoeHits -= 1', note: 'Tagged LanternFlare: the choice requires not Seen.LanternFlare, so it works once in the whole journey, whichever fight you use it in.' })
    const hit = n('dialogue', { text: 'Your blow lands. The {Combat.Foe} staggers.', effects: 'Combat.FoeHits -= 1' })
    const miss = n('dialogue', { text: 'The {Combat.Foe} gets past your guard.', effects: 'Scout.Endurance -= 6' })
    const won = n('condition', { expression: 'Combat.FoeHits <= 0' })
    const fell = n('condition', { expression: 'Scout.Endurance <= 0' })
    const flees = n('dialogue', { text: 'The {Combat.Foe} breaks and flees into the dark.', isEnd: true, note: 'An end of this flow: Play flow carries on in the chapter that called it.' })
    const down = n('dialogue', { text: 'The world tilts. Your lantern rolls from your hand.', isEnd: true, note: 'The chapter checks Scout.Endurance after the fight and ends the story there.' })
    ref.strike = strike
    chain(start, round)
    option(combat, round, strike, 'Strike')
    option(combat, round, flare, 'Raise the lantern high', { requires: 'not Seen.LanternFlare' })
    e(strike, good, 'true')
    e(strike, fair, 'false')
    for (const roll of [good, fair]) {
      e(roll, hit, 'true')
      e(roll, miss, 'false')
    }
    chain(hit, won)
    chain(flare, won)
    e(won, flees, 'true')
    e(won, n('jump', { targetId: round }), 'false')
    chain(miss, fell)
    e(fell, down, 'true')
    e(fell, n('jump', { targetId: round }), 'false')
    layout(combat)
  }
  project.flows[combat.id] = combat

  const gutters = (n: ReturnType<typeof builder>['n']) =>
    n('dialogue', { text: 'Your lantern gutters out. Somewhere ahead, Greyford Tower waits for a warning that will not come.', isEnd: true, note: 'Ending: the lantern goes out.' })

  // --- Chapter 3 first, so the hand-offs can point at it ---------------------
  const tower = createFlow(newId(), '3 · The Watchtower', fChapters, 2)
  const ford = createFlow(newId(), '2 · The Ford', fChapters, 1)
  const forest = createFlow(newId(), '1 · The Forest', fChapters, 0)

  // --- Chapter 1: The Forest -------------------------------------------------
  {
    const flow = forest
    const { n, e, chain } = builder(flow, true)
    const start = n('dialogue', { isStart: true, text: 'Dusk on the Lantern Road. Ash drifts between the pines like gray snow.', note: 'Start here: press Play. The other chapters follow on their own.' })
    const orders = n('dialogue', { speakerId: maren.id, text: 'Wren. This letter goes to Brannoc at Greyford Tower, and it goes before dawn. If the beacon isn’t lit by first light, the valley wakes to the Hollow-born at its doors.' })
    const promise = n('dialogue', { speakerId: wren.id, text: 'I’ll get it there, Captain.' })
    const choose = n('dialogue', { speakerId: maren.id, text: 'Then tell me what the Watch taught you best. One thing. You’ll be carrying enough.' })
    const training = n('hub', { label: 'Your training', note: 'Pick one. Each skill sets a switch the rest of the book checks: choices that need a skill only appear if you have it.' })
    chain(start, orders, promise, choose, training)
    const goodbye = n('dialogue', { speakerId: maren.id, text: 'Good. Keep your lantern lit and your feet on the road. Mostly.' })
    const blurbs: Record<string, string> = {
      Tracking: 'Tracking: read the forest’s trails',
      Healing: 'Healing: know which herbs mend (and start with one)',
      Stealth: 'Stealth: move without a sound',
      'Sixth Sense': 'Sixth Sense: feel danger before it comes',
      Swordcraft: 'Swordcraft: better odds in every fight'
    }
    const learned: string[] = []
    for (const skill of skills) {
      const tech = skill.replace(/ /g, '')
      const learn = n('instruction', { script: `Skill.${tech} = true${skill === 'Healing' ? '\nScout.Herbs += 1' : ''}` })
      option(flow, training, learn, blurbs[skill])
      chain(learn, goodbye)
      learned.push(learn)
      ref[`learn${tech}`] = learn
    }

    const sceneOak = Object.keys(flow.nodes).length
    const oak = n('dialogue', { text: 'An hour on, a fallen oak splits the road. The old road bends left into the dark. A deer trail slips off to the right. Straight ahead: bramble.' })
    const fork = n('hub', { label: 'The fallen oak' })
    chain(goodbye, oak, fork)
    const oldRoad = n('dialogue', { text: 'You keep to the old road. Something pads along beside you, just past the edge of the light.', tag: 'OldRoad' })
    const setUp = fight(n, 'Thornwolf')
    const play = n('call', { flowId: combat.id, note: 'Play flow: runs Combat from its start, then carries on from here.' })
    const alive = n('condition', { expression: 'Scout.Endurance <= 0' })
    const after = n('dialogue', { text: 'The thornwolf limps away into the bracken. You walk on, a little faster.' })
    const trail = n('dialogue', { text: 'Hoofprints, fresh and sure. The trail skirts the oak and finds a sheltered hollow where yarrow grows thick. You pick a handful.', effects: 'Scout.Herbs += 1' })
    const bramble = n('condition', { expression: 'Skill.Stealth', note: 'Stealth slips through; anyone else pays for it in scratches and time.' })
    const slip = n('dialogue', { text: 'You slip between the thorns like smoke.' })
    const scratched = n('dialogue', { text: 'The bramble fights you for every step. Your arms sting, your cloak is in ribbons, and the moon has moved.', effects: 'Scout.Endurance -= 2\nRoad.Delay += 1' })
    Object.assign(ref, { oldRoad, trail, bramble })
    option(flow, fork, oldRoad, 'Keep to the old road')
    option(flow, fork, trail, 'Follow the deer trail (Tracking)', { requires: 'Skill.Tracking' })
    option(flow, fork, bramble, 'Push straight through the bramble')
    chain(oldRoad, setUp, play, alive)
    e(alive, gutters(n), 'true')
    e(alive, after, 'false')
    e(bramble, slip, 'true')
    e(bramble, scratched, 'false')

    // The campfire: what you find depends on how often you've been here (Visits).
    const sceneCamp = Object.keys(flow.nodes).length
    const arrive = n('condition', { expression: 'Visits.Campfire == 0', note: 'Visits.Campfire counts how often the campfire hub has played: the first time, later, and much later read differently.' })
    const first = n('dialogue', { text: 'A ring of stones by the road, the embers still warm. Someone camped here not long ago.' })
    const later = n('condition', { expression: 'Visits.Campfire >= 2' })
    const lower = n('dialogue', { text: 'The fire has burned lower.' })
    const almost = n('dialogue', { text: 'The fire is nearly out. The night is wearing thin.' })
    const camp = n('hub', { label: 'The campfire', tag: 'Campfire' })
    for (const from of [after, trail, slip, scratched]) e(from, arrive)
    e(arrive, first, 'true')
    e(arrive, later, 'false')
    e(later, almost, 'true')
    e(later, lower, 'false')
    for (const x of [first, lower, almost]) e(x, camp)
    const rest = n('dialogue', { text: 'You sit, and let the warmth find your bones.', effects: 'Scout.Endurance += 3\nRoad.Delay += 1' })
    const tea = n('dialogue', { text: 'Yarrow tea: bitter, green, and better than any inn’s ale.', effects: 'Scout.Herbs -= 1\nScout.Endurance += 4' })
    const listen = n('dialogue', { text: 'Under the wind, a sound like a hound breathing. It comes from the river. Whatever waits at the ford, it is not the water.', tag: 'HeardRiver' })
    const onward = n('jump', { targetFlowId: ford.id, note: 'A hand-off: the story carries on at the start of 2 · The Ford.' })
    option(flow, camp, rest, 'Rest by the fire', { once: true })
    option(flow, camp, tea, 'Brew yarrow tea (Healing)', { requires: 'Skill.Healing and Scout.Herbs >= 1', once: true })
    option(flow, camp, listen, 'Listen to the forest (Sixth Sense)', { requires: 'Skill.SixthSense and not Seen.HeardRiver' })
    option(flow, camp, onward, 'Move on toward the river')
    Object.assign(ref, { rest, tea, listen, forestOnward: onward })
    for (const x of [rest, tea, listen]) e(x, n('jump', { targetId: arrive }))
    layoutScenes(flow, [Object.keys(flow.nodes).slice(0, sceneOak), Object.keys(flow.nodes).slice(sceneOak, sceneCamp), since(flow, sceneCamp)])
    frame(flow, 'The Captain’s orders', Object.keys(flow.nodes).slice(0, sceneOak), 'amber')
    frame(flow, 'The fallen oak', Object.keys(flow.nodes).slice(sceneOak, sceneCamp), 'teal')
    frame(flow, 'The campfire', since(flow, sceneCamp), 'rose')
  }
  project.flows[forest.id] = forest

  // --- Chapter 2: The Ford ---------------------------------------------------
  {
    const flow = ford
    flow.maxLength = 160 // the game's dialogue box: translations over it are flagged
    const { n, e, chain } = builder(flow, true)
    const start = n('dialogue', { isStart: true, text: 'The river runs high and black. A lantern bobs on the near bank: a ferry, and a woman older than the ferry.', note: 'This chapter has a character limit of 160 (in the flow’s inspector), as if the game’s text box were small.' })
    const offer = n('dialogue', { speakerId: tamsin.id, text: 'Crossing costs a herb, or a story, or a swim. Do me a favor and pick quickly, lantern-bearer.' })
    const bank = n('hub', { label: 'The ford' })
    chain(start, offer, bank)
    const ask = n('dialogue', { speakerId: tamsin.id, text: 'Halfway over: Brannoc keeps Greyford Tower. He trusts nobody. If he gives you trouble, tell him the river still remembers his name.', tag: 'TamsinTalk', note: 'Only for those who take the ferry. Tagged TamsinTalk: the tower gate offers a choice that requires Seen.TamsinTalk.' })
    const pay = n('dialogue', { speakerId: tamsin.id, text: 'Yarrow. Good. My knees thank you. Get in.', effects: 'Scout.Herbs -= 1' })
    const story = n('dialogue', { speakerId: wren.id, text: 'Have I told you about the thornwolf on the old road?' })
    const heard = n('dialogue', { speakerId: tamsin.id, text: 'You have now, at length. Get in.', effects: 'Road.Delay += 1' })
    const wade = n('instruction', { script: 'Road.Footing = roll(1, 6)', note: 'Dice: a number from 1 to 6, like the die (or the Random Number Table) a gamebook asks you to roll. Explore tries all six.' })
    const holds = n('condition', { expression: 'Road.Footing >= 3', note: '3 or more and you keep your feet: two chances in three.' })
    const dry = n('dialogue', { text: 'Cold to the chest, but your footing holds.' })
    const swept = n('dialogue', { text: 'The river takes your feet, then your pack. You crawl out on the far bank, coughing, one letter lighter.', effects: 'Scout.Endurance -= 3\nScout.HasLetter = false' })
    const drowned = n('condition', { expression: 'Scout.Endurance <= 0' })
    Object.assign(ref, { pay, wade, story })
    option(flow, bank, pay, 'Pay with a herb', { requires: 'Scout.Herbs >= 1' })
    option(flow, bank, story, 'Tell her a story', { requires: 'Seen.OldRoad' })
    option(flow, bank, wade, 'Wade across')
    chain(story, heard)
    chain(wade, holds)
    e(holds, dry, 'true')
    e(holds, swept, 'false')
    chain(swept, drowned)
    e(drowned, gutters(n), 'true')

    // The far bank: a Hollow Hound, unless you heard it coming.
    const sceneFar = Object.keys(flow.nodes).length
    const far = n('condition', { expression: 'Seen.HeardRiver', note: 'Listened at the campfire (Sixth Sense)? Then you know where the hound waits.' })
    for (const from of [pay, heard]) e(from, ask)
    e(ask, far)
    e(dry, far)
    e(drowned, far, 'false')
    const avoid = n('dialogue', { text: 'You remember the breathing in the dark and give the reeds a wide berth. Something huge turns its head, and loses interest.' })
    const hound = n('dialogue', { text: 'The reeds part. A Hollow Hound, all smoke and teeth, steps onto the path.' })
    const setUp = fight(n, 'HollowHound')
    const play = n('call', { flowId: combat.id })
    const alive = n('condition', { expression: 'Scout.Endurance <= 0' })
    const gone = n('dialogue', { text: 'It comes apart like mist in sunlight. The tower is close now.' })
    const onward = n('jump', { targetFlowId: tower.id, note: 'On to 3 · The Watchtower.' })
    e(far, avoid, 'true')
    e(far, hound, 'false')
    chain(hound, setUp, play, alive)
    ref.fordGutters = gutters(n)
    e(alive, ref.fordGutters, 'true')
    e(alive, gone, 'false')
    for (const x of [avoid, gone]) e(x, onward)
    layoutScenes(flow, [Object.keys(flow.nodes).slice(0, sceneFar), since(flow, sceneFar)])
    frame(flow, 'The ferry', Object.keys(flow.nodes).slice(0, sceneFar), 'indigo')
    frame(flow, 'The far bank', since(flow, sceneFar), 'violet')
  }
  project.flows[ford.id] = ford

  // --- Chapter 3: The Watchtower ---------------------------------------------
  {
    const flow = tower
    const { n, e, chain } = builder(flow, true)
    const late = n('condition', { isStart: true, expression: 'Road.Delay >= 2', note: 'Lost time twice on the way (the bramble, a rest, a long story)? Dawn gets there first.' })
    const grey = n('dialogue', { text: 'By the time you reach the tower, the sky over the hills is the color of ash. Bells already ring down the valley: they saw the Hollow-born without you. You weren’t wrong. Just late.', isEnd: true, note: 'Ending: a grey dawn.' })
    const gate = n('dialogue', { text: 'Greyford Tower stands black against a sky only just beginning to pale. The gate is shut.' })
    const who = n('dialogue', { speakerId: brannoc.id, text: 'Who walks the Lantern Road at this hour?' })
    const hub = n('hub', { label: 'At the gate' })
    e(late, grey, 'true')
    e(late, gate, 'false')
    chain(gate, who, hub)
    const letter = n('dialogue', { speakerId: wren.id, text: 'A letter from Captain Maren. Sealed.' })
    const seal = n('dialogue', { speakerId: brannoc.id, text: 'Maren’s seal. Gods. Get up here, quick.' })
    const river = n('dialogue', { speakerId: wren.id, text: 'The river still remembers your name.' })
    const tamsinSent = n('dialogue', { speakerId: brannoc.id, text: '…Tamsin sent you. Then you’re either very lucky or very honest. Come up.' })
    const climb = n('dialogue', { text: 'Old stone, good handholds. Brannoc nearly drops his spear when you swing over the parapet beside him.' })
    const plead = n('dialogue', { speakerId: wren.id, text: 'Please. The Hollow-born are coming. You have to light the beacon.' })
    const no = n('dialogue', { speakerId: brannoc.id, text: 'Pleading is what the Hollow-born do, right before they come in. Go home.' })
    const outside = n('dialogue', { text: 'You light your own lantern on the hill and wave it until your arms ache. Down in the valley, one window lights. Then another. It isn’t a beacon. It’s something.', isEnd: true, note: 'Ending: locked out.' })
    option(flow, hub, letter, 'Show the Captain’s letter', { requires: 'Scout.HasLetter' })
    option(flow, hub, river, 'Tell him the river remembers his name', { requires: 'Seen.TamsinTalk' })
    option(flow, hub, climb, 'Climb the wall (Stealth)', { requires: 'Skill.Stealth' })
    option(flow, hub, plead, 'Plead with him')
    chain(letter, seal)
    chain(river, tamsinSent)
    chain(plead, no, outside)
    const sceneTop = Object.keys(flow.nodes).length
    const top = n('dialogue', { text: 'The beacon is a bowl of oil as wide as a cart. You touch your lantern to it.' })
    const lit = n('dialogue', { text: 'Fire leaps into the dawn. Across the valley, one by one, the other towers answer.', isEnd: true, note: 'Ending: the beacon burns (the best one).' })
    const thanks = n('dialogue', { speakerId: brannoc.id, text: 'Good work, lantern-bearer. Now go and sleep for a week.' })
    Object.assign(ref, { grey, outside, lit, letter, plead, climb, river })
    for (const x of [seal, tamsinSent, climb]) e(x, top)
    chain(top, thanks, lit)
    layoutScenes(flow, [Object.keys(flow.nodes).slice(0, sceneTop), since(flow, sceneTop)])
    frame(flow, 'At the gate', Object.keys(flow.nodes).slice(0, sceneTop), 'slate')
    frame(flow, 'The beacon', since(flow, sceneTop), 'amber')
  }
  project.flows[tower.id] = tower

  // Story tests: the Tests tab in the Play panel. Dice steps pick an outcome (0 = the first: “yes”, or the lowest roll).
  const worn = newId()
  project.scenarios = { [worn]: { id: worn, name: 'Worn out', order: 0, setup: 'Scout.Endurance = 4' } }
  const [t1, t2, t3, t4] = [newId(), newId(), newId(), newId()]
  project.tests = {
    [t1]: { id: t1, name: 'Every road ends, and every ending can happen', order: 0, flowId: forest.id, scenarioId: null, kind: 'explore', allEnd: true, allReached: true, reach: [ref.lit, ref.outside, ref.grey, ref.fordGutters].sort(), checks: 'Scout.Endurance >= 0\nScout.Endurance <= 12' },
    [t2]: {
      id: t2,
      name: 'By the book: Tracking, the ferry, two good blows, the letter',
      order: 1,
      flowId: forest.id,
      scenarioId: null,
      kind: 'play',
      route: [{ choose: ref.learnTracking }, { choose: ref.trail }, { choose: ref.forestOnward }, { choose: ref.pay }, { choose: ref.strike }, { dice: 0 }, { choose: ref.strike }, { dice: 0 }, { choose: ref.letter }],
      stopsAt: ref.lit,
      ends: true,
      checks: 'Scout.Endurance == 12\nScout.Herbs == 0\nRoad.Delay == 0\nSeen.TamsinTalk'
    },
    [t3]: {
      id: t3,
      name: 'The river takes the letter: pleading is all that’s left',
      order: 2,
      flowId: forest.id,
      scenarioId: null,
      kind: 'play',
      route: [{ choose: ref.learnSwordcraft }, { choose: ref.oldRoad }, { choose: ref.strike }, { dice: 0 }, { choose: ref.forestOnward }, { choose: ref.wade }, { dice: 0 }, { choose: ref.strike }, { dice: 0 }, { choose: ref.strike }, { dice: 0 }],
      stopsAt: ref.outside,
      ends: true,
      checks: 'not Scout.HasLetter\nScout.Endurance == 9'
    },
    [t4]: { id: t4, name: 'Worn out: the lantern can go out', order: 3, flowId: forest.id, scenarioId: worn, kind: 'explore', allEnd: true, reach: [ref.fordGutters], checks: '' }
  }
  return project
}

/** Translate part of The Lantern Road into UK English, as a translator part-way through would have. */
function lanternTranslation(project: Project): Project {
  project.languages = { source: 'en-US', targets: ['en-GB'] }
  const byText = new Map<string, string>()
  for (const flow of Object.values(project.flows))
    for (const node of Object.values(flow.nodes)) if (typeof node.data.text === 'string' && typeof node.data.lineId === 'string') byText.set(node.data.text, node.data.lineId)
  const key = (text: string) => {
    const k = byText.get(text)
    if (!k) throw new Error(`No line “${text}”`)
    return k
  }
  const entries: Record<string, { text: string; state: 'draft' | 'final'; source: string }> = {}
  const put = (source: string, text: string, state: 'draft' | 'final', madeFrom = source) => {
    entries[key(source)] = { text, state, source: sourceHash(madeFrom) }
  }
  put('Dusk on the Lantern Road. Ash drifts between the pines like gray snow.', 'Dusk on the Lantern Road. Ash drifts between the pines like grey snow.', 'final')
  put('Wren. This letter goes to Brannoc at Greyford Tower, and it goes before dawn. If the beacon isn’t lit by first light, the valley wakes to the Hollow-born at its doors.', 'Wren. This letter goes to Brannoc at Greyford Tower, and it goes before dawn. If the beacon isn’t lit by first light, the valley wakes to the Hollow-born at its doors.', 'final')
  // Translated from an earlier wording of the line, so it shows as outdated.
  put('I’ll get it there, Captain.', 'I will get it there, Captain.', 'final', 'I will get it there, Captain.')
  put('Crossing costs a herb, or a story, or a swim. Do me a favor and pick quickly, lantern-bearer.', 'Crossing costs a herb, or a story, or a swim. Do me a favour and pick quickly, lantern-bearer.', 'draft')
  put('By the time you reach the tower, the sky over the hills is the color of ash. Bells already ring down the valley: they saw the Hollow-born without you. You weren’t wrong. Just late.', 'By the time you reach the tower, the sky over the hills is the colour of ash. Bells already ring down the valley: they saw the Hollow-born without you. You weren’t wrong. Just late.', 'final')
  entries['Brannoc.Bio'] = { text: 'Gatewarden of Greyford Tower. Sleeps in his armour, trusts nobody, and is usually right not to.', state: 'final', source: sourceHash('Gatewarden of Greyford Tower. Sleeps in his armor, trusts nobody, and is usually right not to.') }
  project.translations = { 'en-GB': { entries } }
  return project
}

async function picture(file: string, name: string) {
  const bytes = new Uint8Array(readFileSync(`${ART}/${file}.webp`))
  return createImageItem({ id: newId(), name, type: 'image/webp', width: 256, height: 256, bytes })
}

/** Added after everything else, so the pictures' ids don't shift the rest of the demo's. */
async function withPictures(project: Project, pictures: Pictures): Promise<Project> {
  const byName = new Map(Object.values(project.entities).map((e) => [e.technicalName, e.id]))
  for (const [tech, { portrait, images }] of Object.entries(pictures.entities)) {
    const id = byName.get(tech)
    if (!id) throw new Error(`No entity ${tech}`)
    if (portrait) attachImages(project, id, [await picture(...portrait)], 'portrait')
    if (images) attachImages(project, id, await Promise.all(images.map((i) => picture(...i))), 'images')
  }
  for (const u of pictures.unused ?? []) {
    const item = await picture(...u)
    project.media = { ...project.media, [item.id]: item }
  }
  return project
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })
  seedIds(1)
  const coffee = await withPictures(asCurrentFormat(withLineIds(coffeeOrder())), {
    entities: {
      Pip: { portrait: ['pip', 'Pip, behind the counter'], images: [['cafe-sketch', 'The café counter']] },
      You: { portrait: ['you', 'You, in your best scarf'] }
    }
  })
  writeFileSync(`${OUT}/coffee-order.skein.json`, serializeProject(coffee))
  seedIds(2)
  const heist = await withPictures(asCurrentFormat(withLineIds(museumHeist())), {
    entities: {
      Rook: { portrait: ['rook', 'Rook'] },
      Juni: { portrait: ['juni', 'Juni, headset on'] },
      Bruno: { portrait: ['bruno', 'Bruno'] },
      Vex: { portrait: ['vex', 'Madame Vex'] },
      Gustav: { portrait: ['gustav', 'Gustav (and Biscuit’s tail)'] },
      Blueprints: { portrait: ['blueprints', 'Blueprints'] },
      JadeMonkey: { portrait: ['jade-monkey', 'The Jade Monkey'] },
      GrandGallery: { portrait: ['grand-gallery', 'The Grand Gallery by moonlight'] },
      GetawayVan: { portrait: ['getaway-van', 'The flower van'] }
    },
    unused: [['van-first-sketch', 'Van, first idea']]
  })
  writeFileSync(`${OUT}/museum-heist.skein.json`, serializeProject(heist))
  seedIds(3)
  const lantern = await withPictures(lanternTranslation(asCurrentFormat(withLineIds(lanternRoad()))), {
    entities: {
      Wren: { portrait: ['wren', 'Wren, lantern raised'] },
      Maren: { portrait: ['maren', 'Captain Maren'] },
      Tamsin: { portrait: ['tamsin', 'Old Tamsin at the ferry'] },
      Brannoc: { portrait: ['brannoc', 'Brannoc on the wall'] },
      Thornwolf: { portrait: ['thornwolf', 'A thornwolf'] },
      HollowHound: { portrait: ['hollow-hound', 'A Hollow Hound'] }
    }
  })
  writeFileSync(`${OUT}/lantern-road.skein.json`, serializeProject(lantern))
  console.log(`Wrote ${OUT}/coffee-order.skein.json, ${OUT}/museum-heist.skein.json and ${OUT}/lantern-road.skein.json`)
}

void main()
