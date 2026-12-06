import { readFileSync } from 'fs'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { buildExport } from './export/build'
import { SkeinStory, SkeinWorld } from './export/runtime'
import { localizeExport, PSEUDO, pseudoText, textIn } from './localize'
import { parseProject } from './parse'
import { sourceHash, sourceTexts } from './translations'

const load = (name: string) => {
  const r = parseProject(readFileSync(`src/renderer/src/demos/${name}.skein.json`, 'utf8'))
  if (!r.ok) throw new Error(r.error)
  return r.project
}

describe('play in a language', () => {
  it('pseudo-language: accented, about 40% longer, placeholders and literal braces untouched', () => {
    expect(pseudoText('Morning!')).toBe('[Ḿöŕñîñĝ!···]')
    expect(pseudoText('You have {Player.Coins} left.')).toMatch(/^\[Ýöü ĥáṽé \{Player\.Coins\} ľéƒţ\.·+\]$/)
    expect(pseudoText('A {{brace}}')).toContain('{{')
    expect(pseudoText('')).toBe('')
  })

  it('swaps in translations where there are some, keeps the source elsewhere', () => {
    const p = load('lantern-road')
    const { file } = buildExport(p)
    const gb = localizeExport(file, p, 'en-GB')
    const texts = Object.values(gb.flows).flatMap((f) => Object.values(f.nodes)).flatMap((n) => (n.type === 'dialogue' ? [n.text] : []))
    expect(texts).toContain('Dusk on the Lantern Road. Ash drifts between the pines like grey snow.')
    expect(texts).toContain('The river runs high and black. A lantern bobs on the near bank: a ferry, and a woman older than the ferry.') // not translated: source
    expect(gb.entities.Brannoc.values.Bio).toContain('armour') // a Translatable property
    expect(file.entities.Brannoc.values.Bio).toContain('armor') // the export itself is untouched
    expect(localizeExport(file, p, null)).toBe(file)
    expect(localizeExport(file, p, 'en-US')).toBe(file)
  })

  it('translates choices, hub labels and names too, and the runtime fills placeholders after translating', () => {
    const base = load('coffee-order')
    const sources = [...sourceTexts(base).values()]
    const again = sources.find((s) => s.text.startsWith('Anything else?'))!
    const choice = sources.find((s) => s.kind === 'choice' && s.text.startsWith('A ginger biscuit'))!
    const p = produce(base, (d) => {
      d.languages.targets = ['de']
      d.translations = {
        de: {
          entries: {
            [again.key]: { text: 'Noch etwas? Du hast noch {Player.Coins}.', state: 'draft', source: sourceHash(again.text) },
            [choice.key]: { text: 'Ein Ingwerkeks (1 Münze)', state: 'final', source: sourceHash(choice.text) },
            'Pip.name': { text: 'Pip die Barista', state: 'final', source: sourceHash('Pip the Barista') }
          }
        }
      }
    })
    const de = localizeExport(buildExport(p).file, p, 'de')
    expect(de.entities.Pip.name).toBe('Pip die Barista')
    const flow = Object.values(de.flows)[0]
    const s = new SkeinStory(new SkeinWorld(de), flow.id)
    let beat = s.start()
    while (beat.kind === 'line' && beat.choices.length === 1) beat = s.choose(0)
    if (beat.kind === 'end') throw new Error('ended')
    const biscuit = beat.choices.findIndex((c) => c.text === 'Ein Ingwerkeks (1 Münze)')
    expect(biscuit).toBeGreaterThanOrEqual(0)
    beat = s.choose(biscuit)
    const said: string[] = []
    for (let i = 0; i < 6 && beat.kind === 'line'; i++) {
      said.push(beat.text)
      beat = s.choose(0)
    }
    expect(said).toContain('Noch etwas? Du hast noch 4.')
  })

  it('textIn: pseudo for any text, the source for the source language', () => {
    const p = load('lantern-road')
    expect(textIn(p, PSEUDO, undefined, 'Hi')).toBe('[Ĥî·]')
    expect(textIn(p, 'en-US', 'x', 'Hi')).toBe('Hi')
  })
})
