import { beforeEach, describe, expect, it } from 'vitest'
import { createEmptyProject } from '@shared/factory'
import { lineIdOf } from '@shared/lineIds'
import { sourceHash, translationStatus } from '@shared/translations'
import { addNode, updateNodeData } from './flowOps'
import { addTargetLanguage, removeTargetLanguage, setProofread, setSourceLanguage, setSourceText, setTranslation, setTranslationState } from './ops'
import { sourceTexts } from '@shared/translations'
import { useProjectStore } from './projectStore'

const s = () => useProjectStore.getState()
const p = () => s().project!
let flowId = ''
let key = ''

beforeEach(() => {
  s().loadProject(createEmptyProject('Languages'), null)
  flowId = Object.keys(p().flows)[0]
  const n = addNode(flowId, 'dialogue', { x: 0, y: 0 })!
  updateNodeData(flowId, n, { text: 'You have {Player.Coins} coins.' })
  key = lineIdOf(p().flows[flowId].nodes[n])!
  addTargetLanguage('de')
})

describe('languages and translations in the editor', () => {
  it('adds and removes languages, never the source twice', () => {
    addTargetLanguage('de')
    addTargetLanguage('en')
    expect(p().languages).toEqual({ source: 'en', targets: ['de'] })
    setSourceLanguage('de') // a target can't become the source
    expect(p().languages.source).toBe('en')
  })

  it('writes a translation as a draft stamped with the source, and clears it when emptied', () => {
    setTranslation('de', key, 'Du hast {Player.Coins} Münzen.', 'You have {Player.Coins} coins.')
    expect(p().translations?.de.entries[key]).toEqual({ text: 'Du hast {Player.Coins} Münzen.', state: 'draft', source: sourceHash('You have {Player.Coins} coins.') })
    setTranslation('fr', key, 'Non', 'x') // not a target: ignored
    expect(p().translations?.fr).toBeUndefined()
    setTranslation('de', key, '  ', 'You have {Player.Coins} coins.')
    expect(p().translations?.de.entries[key]).toBeUndefined()
  })

  it('Mark final confirms against today’s source; editing the source makes it outdated, editing the translation a draft', () => {
    setTranslation('de', key, 'Du hast {Player.Coins} Münzen.', 'You have {Player.Coins} coins.')
    setTranslationState('de', [{ key, sourceText: 'You have {Player.Coins} coins.' }], 'final')
    expect(translationStatus(p(), 'de', key)).toBe('final')
    const node = Object.values(p().flows[flowId].nodes)[0]
    updateNodeData(flowId, node.id, { text: 'You have {Player.Coins} coins left.' })
    expect(translationStatus(p(), 'de', key)).toBe('outdated')
    setTranslationState('de', [{ key, sourceText: 'You have {Player.Coins} coins left.' }], 'final')
    expect(translationStatus(p(), 'de', key)).toBe('final')
    setTranslation('de', key, 'Du hast noch {Player.Coins} Münzen.', 'You have {Player.Coins} coins left.')
    expect(translationStatus(p(), 'de', key)).toBe('draft')
  })

  it('removing a language takes its translations, and one undo brings both back', () => {
    setTranslation('de', key, 'Hallo', 'You have {Player.Coins} coins.')
    removeTargetLanguage('de')
    expect(p().languages.targets).toEqual([])
    expect(p().translations).toBeUndefined()
    s().undo()
    expect(p().languages.targets).toEqual(['de'])
    expect(p().translations?.de.entries[key].text).toBe('Hallo')
  })

  it('proofreading marks a source text, and an edit afterwards un-marks it', () => {
    const src = 'You have {Player.Coins} coins.'
    setProofread([{ key, sourceText: src }], true)
    expect(translationStatus(p(), 'en', key)).toBe('final')
    expect(p().translations?.en.entries[key].text).toBeUndefined()
    setSourceText(sourceTexts(p()).get(key)!, 'You have {Player.Coins} coins left.')
    expect(Object.values(p().flows[flowId].nodes)[0].data.text).toBe('You have {Player.Coins} coins left.')
    expect(translationStatus(p(), 'en', key)).toBe('outdated')
    setProofread([{ key, sourceText: 'x' }], false)
    expect(p().translations?.en).toBeUndefined()
  })
})
