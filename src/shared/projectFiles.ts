/**
 * Project folders: one file per flow.
 *
 *   My Story.skein/
 *     project.json                      everything except flows (and their tests)
 *     flows/
 *       the-order.3f9a2c.json           one flow, plus the story tests for it
 *     media/
 *       pip-smiling.3f9a2c71.webp       an image (format 9), named after its content
 *
 * Two people editing different flows never touch the same file, and a flow's
 * tests travel with it. A flow's file name is its name plus the start of its
 * id, so renaming a flow is a rename in git (and two flows with the same name
 * never clash). Every file is written by the same canonical serializer as a
 * single-file project, so saving an unchanged project changes nothing.
 *
 * In memory a folder project is the same Project as a single file: only
 * saving and loading know the difference. Media bytes travel inside the media
 * entries (`data`, base64); here they move out to media/ files and back.
 * In ProjectFiles a media file is carried as base64 text too, and the storage
 * code (browser or Node) reads and writes its real bytes.
 */
import { describeJsonError, findConflictMarker, isPlainObject, parseRaw, type ParseResult } from './parse'
import { MEDIA_DIR, MEDIA_FILE_PATTERN } from './media'
import { isLanguageTag } from './translations'
import type { Flow, MediaItem, Project, StoryTest } from './schema'
import { serializeCanonical } from './serialize'

export const PROJECT_FILE = 'project.json'
export const FLOWS_DIR = 'flows'
/** Folder projects are named "<Project>.skein". */
export const FOLDER_SUFFIX = '.skein'
export const FLOW_FORMAT = 'skein.flow'
/** Format 10: one file per language, translations/<tag>.json. */
export const TRANSLATIONS_DIR = 'translations'
export const TRANSLATIONS_FORMAT = 'skein.translations'

/** A translation file's path for a language tag ("translations/en-GB.json"). */
export function translationPath(language: string): string {
  return `${TRANSLATIONS_DIR}/${language}.json`
}

export function isTranslationPath(path: string): boolean {
  return path.startsWith(`${TRANSLATIONS_DIR}/`) && path.toLowerCase().endsWith('.json')
}

/** Relative path (always with `/`) → file contents. Files under media/ are base64. */
export type ProjectFiles = Record<string, string>

export function isMediaPath(path: string): boolean {
  return path.startsWith(`${MEDIA_DIR}/`)
}

/** A project path is a folder project when it points at a project.json. */
export function isFolderProjectPath(path: string): boolean {
  return /(^|[\\/])project\.json$/i.test(path)
}

/** "The Order" + "3f9a2c71-…" → "the-order.3f9a2c.json" */
export function flowFileName(flow: Pick<Flow, 'id' | 'name'>): string {
  const slug =
    flow.name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/-+$/, '') || 'flow'
  const id = flow.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'x'
  return `${slug}.${id}.json`
}

/** The files a project is saved as, keyed by relative path. */
export function splitProject(project: Project): ProjectFiles {
  const files: ProjectFiles = {}
  const testsByFlow = new Map<string, Record<string, StoryTest>>()
  const leftover: Record<string, StoryTest> = {}
  for (const t of Object.values(project.tests ?? {})) {
    if (project.flows[t.flowId]) testsByFlow.set(t.flowId, { ...(testsByFlow.get(t.flowId) ?? {}), [t.id]: t })
    else leftover[t.id] = t // a test of a missing flow stays visible (the runner reports it)
  }

  const used = new Set<string>()
  for (const flow of Object.values(project.flows).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    let name = flowFileName(flow)
    // Two flows whose names and id starts match (only possible with hand-made ids): keep both.
    for (let i = 2; used.has(name); i++) name = flowFileName({ ...flow, name: `${flow.name} ${i}` })
    used.add(name)
    const tests = testsByFlow.get(flow.id)
    files[`${FLOWS_DIR}/${name}`] = serializeCanonical({ format: FLOW_FORMAT, ...flow, ...(tests ? { tests } : {}) })
  }

  // Images: the bytes go to their own files, the entries stay in project.json without them.
  let media: Record<string, MediaItem> | undefined
  if (project.media) {
    media = {}
    for (const [id, item] of Object.entries(project.media)) {
      const { data, ...entry } = item
      media[id] = entry
      if (data !== undefined && MEDIA_FILE_PATTERN.test(item.file)) files[item.file] = data
    }
  }

  // Translations: one file per language, so translators and writers rarely touch the same file.
  for (const [language, file] of Object.entries(project.translations ?? {})) {
    if (!isLanguageTag(language)) continue // repairIntegrity drops these on load
    files[translationPath(language)] = serializeCanonical({ format: TRANSLATIONS_FORMAT, language, ...file })
  }

  const { flows: _flows, tests: _tests, media: _media, translations: _translations, ...rest } = project
  files[PROJECT_FILE] = serializeCanonical({
    ...rest,
    ...(media ? { media } : {}),
    ...(Object.keys(leftover).length ? { tests: leftover } : {})
  })
  return files
}

/**
 * Load a project folder: check every file (merge-conflict markers and JSON
 * errors are reported with the file's name), put the project back together,
 * then migrate, validate and repair it like a single file.
 */
export function parseProjectFiles(files: ProjectFiles): ParseResult {
  const main = files[PROJECT_FILE]
  if (main === undefined) return { ok: false, error: `This folder has no ${PROJECT_FILE}, so it isn't a Skein project.` }

  const read = (path: string): { ok: true; value: unknown } | { ok: false; error: string } => {
    const raw = files[path]
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
    const conflict = findConflictMarker(text)
    if (conflict !== null) {
      return {
        ok: false,
        error: `${path} contains unresolved merge-conflict markers (first one on line ${conflict}). Resolve the conflict in your merge tool or text editor, then open the project again.`
      }
    }
    try {
      return { ok: true, value: JSON.parse(text) }
    } catch (err) {
      return { ok: false, error: `${path}: ${describeJsonError(text, err)}` }
    }
  }

  const head = read(PROJECT_FILE)
  if (!head.ok) return head
  if (!isPlainObject(head.value)) return { ok: false, error: `${PROJECT_FILE} isn't a Skein project.` }
  const raw: Record<string, unknown> = { ...head.value }
  const flows: Record<string, unknown> = {}
  const tests: Record<string, unknown> = isPlainObject(raw.tests) ? { ...raw.tests } : {}
  const repairs: string[] = []

  const flowPaths = Object.keys(files)
    .filter((p) => p.startsWith(`${FLOWS_DIR}/`) && p.toLowerCase().endsWith('.json'))
    .sort()
  for (const path of flowPaths) {
    const r = read(path)
    if (!r.ok) return r
    if (!isPlainObject(r.value) || typeof r.value.id !== 'string' || (r.value.format !== undefined && r.value.format !== FLOW_FORMAT)) {
      return { ok: false, error: `${path} isn't a Skein flow. Move it out of the flows folder, or fix it, then open the project again.` }
    }
    const { format: _format, tests: flowTests, ...flow } = r.value
    if (flows[flow.id as string]) {
      repairs.push(`${path} is a second copy of a flow that's already in the project; it was left out. Delete the file once you've checked it.`)
      continue
    }
    flows[flow.id as string] = flow
    if (isPlainObject(flowTests)) Object.assign(tests, flowTests)
  }

  // Images: put each file's bytes back into its entry. A missing file leaves the
  // entry without data (the Problems panel reports it); nothing fails to load.
  if (isPlainObject(raw.media)) {
    const media: Record<string, unknown> = {}
    for (const [id, item] of Object.entries(raw.media)) {
      if (isPlainObject(item) && typeof item.file === 'string' && isMediaPath(item.file) && typeof files[item.file] === 'string' && files[item.file] !== '') {
        media[id] = { ...item, data: files[item.file] }
      } else media[id] = item
    }
    raw.media = media
  }

  // Translations: each file's entries, filed under the language it says it's for.
  const translations: Record<string, unknown> = isPlainObject(raw.translations) ? { ...raw.translations } : {}
  for (const path of Object.keys(files).filter(isTranslationPath).sort()) {
    const r = read(path)
    if (!r.ok) return r
    const v = r.value
    const fromName = path.slice(TRANSLATIONS_DIR.length + 1, -'.json'.length)
    if (!isPlainObject(v) || (v.format !== undefined && v.format !== TRANSLATIONS_FORMAT)) {
      return { ok: false, error: `${path} isn't a Skein translation file. Move it out of the translations folder, or fix it, then open the project again.` }
    }
    const language = typeof v.language === 'string' ? v.language : fromName
    const { format: _format, language: _language, ...file } = v
    translations[language] = file
  }
  if (Object.keys(translations).length) raw.translations = translations
  else delete raw.translations

  raw.flows = flows
  if (Object.keys(tests).length) raw.tests = tests
  else delete raw.tests
  return parseRaw(raw, repairs)
}

/**
 * Which files to write and which old flow files to delete, given what's on disk
 * now. A media file that's already there is never rewritten (its name comes from
 * its content, so it holds the same bytes), and media files are only deleted
 * when the person asked (Delete unused in Problems): `pruneMedia`. So `existing` only
 * needs media paths, not their contents.
 */
export function planWrite(
  next: ProjectFiles,
  existing: ProjectFiles,
  /** Media files the person chose to delete (Delete unused in Problems). Only these are ever removed, and only when unused. */
  pruneMedia: readonly string[] = []
): { write: ProjectFiles; remove: string[] } {
  const write: ProjectFiles = {}
  for (const [path, text] of Object.entries(next)) {
    if (isMediaPath(path) ? !(path in existing) : existing[path] !== text) write[path] = text
  }
  const remove = Object.keys(existing).filter((p) => ((p.startsWith(`${FLOWS_DIR}/`) && p.toLowerCase().endsWith('.json')) || isTranslationPath(p)) && !(p in next))
  for (const p of [...new Set(pruneMedia)].sort()) if (MEDIA_FILE_PATTERN.test(p) && p in existing && !(p in next)) remove.push(p)
  return { write, remove }
}
