import { readFileSync } from 'fs'
import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { parseProject, parseRaw } from './parse'
import { parseProjectFiles, planWrite, splitProject, translationPath } from './projectFiles'
import type { Project } from './schema'
import { SCHEMA_VERSION } from './schema'
import { serializeProject } from './serialize'
import { isLanguageTag, lengthLimit, placeholderMismatch, sourceHash, sourceTexts, statusOf, textLength, translatedText, translationStatus, unusedTranslationKeys } from './translations'

const coffee = (): Project => {
  const r = parseProject(readFileSync('src/renderer/src/demos/coffee-order.skein.json', 'utf8'))
  if (!r.ok) throw new Error(r.error)
  return r.project
}

/** The demo with a UK English translation of its first line and Pip's name. */
function translated() {
  const p = coffee()
  const sources = sourceTexts(p)
  const line = [...sources.values()].find((s) => s.kind === 'line')!
  return {
    line,
    project: produce(p, (d) => {
      d.languages.targets = ['en-GB']
      d.translations = {
        'en-GB': {
          entries: {
            [line.key]: { text: `${line.text} (UK)`, state: 'final', source: sourceHash(line.text) },
            'Pip.name': { text: 'Pip the Barista', state: 'draft', source: sourceHash('Pip the Barista') },
            OLD_000000: { text: 'gone', state: 'draft', source: 'deadbeef' }
          }
        }
      }
    })
  }
}

describe('translations (format 10)', () => {
  it('hashes source text stably, ignoring spaces at the ends', () => {
    expect(sourceHash('Morning!')).toBe(sourceHash('  Morning!\n'))
    expect(sourceHash('Morning!')).not.toBe(sourceHash('Morning.'))
    expect(sourceHash('Morning!')).toMatch(/^[0-9a-f]{8}$/)
  })

  it('lists every translatable text by key: lines, choices, names, translatable properties', () => {
    const p = coffee()
    const sources = sourceTexts(p)
    const kinds = new Set([...sources.values()].map((s) => s.kind))
    expect(kinds).toEqual(new Set(['line', 'hub', 'choice', 'name']))
    expect(sources.get('Pip.name')?.text).toBe('Pip the Barista')
    const pip = Object.values(p.entities).find((e) => e.technicalName === 'Pip')!
    const template = p.templates[pip.templateId]
    const bio = Object.values(template.properties).find((x) => x.technicalName === 'Bio')!
    const withBio = produce(p, (d) => void (d.templates[pip.templateId].properties[bio.id].translatable = true))
    expect(sourceTexts(withBio).get('Pip.Bio')?.kind).toBe('property')
  })

  it('knows where each translation stands, and works out outdated', () => {
    const { project, line } = translated()
    expect(translationStatus(project, 'en-GB', line.key)).toBe('final')
    expect(translationStatus(project, 'en-GB', 'Pip.name')).toBe('draft')
    expect(translationStatus(project, 'en-GB', 'You.name')).toBe('missing')
    const edited = produce(project, (d) => {
      d.flows[line.flowId!].nodes[line.nodeId!].data.text = 'Something else entirely.'
    })
    expect(translationStatus(edited, 'en-GB', line.key)).toBe('outdated')
    expect(statusOf({ text: '  ', state: 'final', source: 'x' }, 'x')).toBe('missing')
    expect(statusOf({ state: 'final', source: sourceHash('x') }, 'x', true)).toBe('final') // proofread source
  })

  it('shows the translation where there is one, the source otherwise', () => {
    const { project, line } = translated()
    expect(translatedText(project, 'en-GB', line.key, line.text)).toBe(`${line.text} (UK)`)
    expect(translatedText(project, 'en-GB', 'You.name', 'You')).toBe('You')
    expect(translatedText(project, null, line.key, line.text)).toBe(line.text)
    expect(translatedText(project, 'en-US', line.key, line.text)).toBe(line.text)
  })

  it('finds entries whose line is gone', () => {
    expect(unusedTranslationKeys(translated().project)).toEqual([{ language: 'en-GB', key: 'OLD_000000' }])
  })

  it('saves one file per language in a project folder, and reads them back', () => {
    const { project } = translated()
    const files = splitProject(project)
    expect(Object.keys(files).filter((f) => f.startsWith('translations/'))).toEqual([translationPath('en-GB')])
    expect(JSON.parse(files['translations/en-GB.json'])).toMatchObject({ format: 'skein.translations', language: 'en-GB' })
    expect(JSON.parse(files['project.json']).translations).toBeUndefined()
    const back = parseProjectFiles(files)
    if (!back.ok) throw new Error(back.error)
    expect(serializeProject(back.project)).toBe(serializeProject(project))
  })

  it('keeps them inside a single file too', () => {
    const { project } = translated()
    const back = parseProject(serializeProject(project))
    if (!back.ok) throw new Error(back.error)
    expect(back.project.translations?.['en-GB'].entries['Pip.name'].state).toBe('draft')
  })

  it('deletes a language file only when the language is gone', () => {
    const { project } = translated()
    const files = splitProject(project)
    const without = splitProject(produce(project, (d) => void delete d.translations))
    expect(planWrite(without, files).remove).toEqual(['translations/en-GB.json'])
    expect(planWrite(files, files).remove).toEqual([])
  })

  it('opens a format 9 project with English as its source and nothing translated', () => {
    const p = coffee()
    const raw = JSON.parse(serializeProject(p))
    delete raw.languages
    const r = parseRaw({ ...raw, schemaVersion: 9 })
    if (!r.ok) throw new Error(r.error)
    expect(r.project.schemaVersion).toBe(SCHEMA_VERSION)
    expect(r.project.languages).toEqual({ source: 'en', targets: [] })
    expect(r.project.translations).toBeUndefined()
    expect(r.upgraded?.from).toBe(9)
  })

  it('tidies the language list and drops translations under a bad tag', () => {
    const raw = JSON.parse(serializeProject(coffee()))
    raw.languages = { source: 'en-US', targets: ['en-GB', 'en-GB', 'en-US'] }
    raw.translations = { '../evil': { entries: {} }, 'en-GB': { entries: {} } }
    const r = parseRaw(raw)
    if (!r.ok) throw new Error(r.error)
    expect(r.project.languages.targets).toEqual(['en-GB'])
    expect(Object.keys(r.project.translations ?? {})).toEqual(['en-GB'])
    expect(r.repairs?.length).toBeGreaterThanOrEqual(2)
  })

  it('accepts real language tags only', () => {
    for (const t of ['en', 'en-GB', 'pt-BR', 'zh-Hant', 'es-419']) expect(isLanguageTag(t)).toBe(true)
    for (const t of ['EN', 'english', 'en_GB', '../x', '']) expect(isLanguageTag(t)).toBe(false)
  })
})

describe('translation checks', () => {
  it('spots placeholders a translation lost or gained', () => {
    expect(placeholderMismatch('You have {Player.Coins} coins.', 'Du hast {Player.Coins} Münzen.')).toEqual({ missing: [], extra: [] })
    expect(placeholderMismatch('You have {Player.Coins} coins.', 'Du hast { Player.Coins } Münzen.')).toEqual({ missing: [], extra: [] })
    expect(placeholderMismatch('You have {Player.Coins} coins.', 'Du hast Münzen.')).toEqual({ missing: ['Player.Coins'], extra: [] })
    expect(placeholderMismatch('Hi.', 'Hallo {Player.Name}.')).toEqual({ missing: [], extra: ['Player.Name'] })
  })

  it('takes the line’s own character limit, else its flow’s', () => {
    const { project, line } = translated()
    expect(lengthLimit(project, line)).toBeNull()
    const withFlow = produce(project, (d) => void (d.flows[line.flowId!].maxLength = 40))
    expect(lengthLimit(withFlow, line)).toBe(40)
    const withLine = produce(withFlow, (d) => void (d.flows[line.flowId!].nodes[line.nodeId!].data.maxLength = 20))
    expect(lengthLimit(withLine, line)).toBe(20)
    expect(lengthLimit(withLine, sourceTexts(withLine).get('Pip.name'))).toBeNull()
  })

  it('counts characters as people do', () => {
    expect(textLength('Café 👍🏽')).toBe(6)
  })
})
