/**
 * Play in a language: a copy of a game export with every translatable text
 * swapped for its translation (lines, choice text, hub labels, entity names
 * and translatable properties). Texts without a translation keep the source,
 * as a game would. Placeholders are filled in afterwards by the runtime, from
 * the same compiled expressions, so a translation can move them around freely.
 *
 * The pseudo-language swaps every text for a stretched, accented copy of the
 * source ("[Ḿöŕñîñĝ!·····]"): play in it to find text that is hard-coded in
 * the game or too long for its box, before any translator is paid.
 */
import type { ExportFile } from './export/types'
import type { Project } from './schema'

/** The built-in pseudo-language's tag (the pseudo-locale tag Windows uses). Never exported unless asked. */
export const PSEUDO = 'qps-ploc'

const ACCENTS: Record<string, string> = {
  a: 'á', b: 'ƀ', c: 'ç', d: 'ď', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'î', j: 'ĵ', k: 'ķ', l: 'ľ', m: 'ḿ', n: 'ñ', o: 'ö', p: 'þ', q: 'ǫ', r: 'ŕ', s: 'š', t: 'ţ', u: 'ü', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'Á', B: 'Ɓ', C: 'Ç', D: 'Ď', E: 'É', F: 'Ƒ', G: 'Ĝ', H: 'Ĥ', I: 'Î', J: 'Ĵ', K: 'Ķ', L: 'Ľ', M: 'Ḿ', N: 'Ñ', O: 'Ö', P: 'Þ', Q: 'Ǫ', R: 'Ŕ', S: 'Š', T: 'Ţ', U: 'Ü', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž'
}

/** "Morning!" → "[Ḿöŕñîñĝ!·····]": accented, about 40% longer, placeholders and {{ }} left exactly as they are. */
export function pseudoText(text: string): string {
  if (!text.trim()) return text
  let out = ''
  let letters = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if ((c === '{' && text[i + 1] === '{') || (c === '}' && text[i + 1] === '}')) {
      out += c + c
      i++
      continue
    }
    if (c === '{') {
      const close = text.indexOf('}', i)
      if (close > i) {
        out += text.slice(i, close + 1)
        i = close
        continue
      }
    }
    if (/\p{L}/u.test(c)) letters++
    out += ACCENTS[c] ?? c
  }
  return `[${out}${'·'.repeat(Math.max(1, Math.round(letters * 0.4)))}]`
}

/** A text as shown in a language: the translation where there is one, the pseudo version, or the source. */
export function textIn(project: Project, lang: string | null, key: string | undefined, source: string): string {
  if (!lang || lang === project.languages.source || !source) return source
  if (lang === PSEUDO) return pseudoText(source)
  const t = key ? project.translations?.[lang]?.entries[key]?.text : undefined
  return t?.trim() ? t : source
}

/** A copy of the export with every translatable text in `lang` (null or the source language: the export itself). */
export function localizeExport(file: ExportFile, project: Project, lang: string | null): ExportFile {
  if (!lang || lang === project.languages.source) return file
  const out = structuredClone(file)
  for (const flow of Object.values(out.flows)) {
    for (const node of Object.values(flow.nodes)) {
      if (node.type === 'dialogue') {
        node.text = textIn(project, lang, node.line, node.text)
        if (node.menuText) node.menuText = textIn(project, lang, node.menuLine, node.menuText)
      } else if (node.type === 'hub') {
        node.label = textIn(project, lang, node.line, node.label)
      }
      if ('choices' in node && node.choices) for (const c of node.choices) if (c?.text) c.text = textIn(project, lang, c.line, c.text)
    }
  }
  const translatable = new Map<string, Set<string>>() // template technical name → translatable text properties
  for (const t of Object.values(project.templates)) {
    translatable.set(t.technicalName, new Set(Object.values(t.properties).filter((p) => p.translatable && (p.type === 'text' || p.type === 'longText')).map((p) => p.technicalName)))
  }
  for (const [tech, entity] of Object.entries(out.entities)) {
    entity.name = textIn(project, lang, `${tech}.name`, entity.name)
    for (const prop of translatable.get(entity.template) ?? []) {
      const v = entity.values[prop]
      if (typeof v === 'string') entity.values[prop] = textIn(project, lang, `${tech}.${prop}`, v)
    }
  }
  return out
}
