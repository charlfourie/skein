import { promises as fs } from 'fs'
import { join } from 'path'
import { MEDIA_DIR, base64Size, base64ToBytes, bytesToBase64 } from '../shared/media'
import { FLOWS_DIR, PROJECT_FILE, TRANSLATIONS_DIR, isMediaPath, isTranslationPath, planWrite, splitProject, type ProjectFiles } from '../shared/projectFiles'
import type { Project } from '../shared/schema'
import { hashText, readTextFile, writeFileAtomic } from './storage'

async function listDir(path: string): Promise<string[]> {
  try {
    return (await fs.readdir(path)).sort()
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
    return []
  }
}

/**
 * Read a project folder's files: project.json, flows/*.json and media/* (temp
 * files and hidden files are skipped). Media files come back as base64; with
 * `media: 'names'`, only their names are listed (contents empty), which is all
 * a save needs.
 */
export async function readProjectFolder(dir: string, options: { media?: 'contents' | 'names' } = {}): Promise<ProjectFiles> {
  const files: ProjectFiles = { [PROJECT_FILE]: await readTextFile(join(dir, PROJECT_FILE)) }
  for (const name of await listDir(join(dir, FLOWS_DIR))) {
    if (name.startsWith('.') || !name.toLowerCase().endsWith('.json')) continue
    files[`${FLOWS_DIR}/${name}`] = await readTextFile(join(dir, FLOWS_DIR, name))
  }
  for (const name of await listDir(join(dir, TRANSLATIONS_DIR))) {
    if (name.startsWith('.') || !name.toLowerCase().endsWith('.json')) continue
    files[`${TRANSLATIONS_DIR}/${name}`] = await readTextFile(join(dir, TRANSLATIONS_DIR, name))
  }
  for (const name of await listDir(join(dir, MEDIA_DIR))) {
    if (name.startsWith('.') || name.endsWith('.tmp')) continue
    files[`${MEDIA_DIR}/${name}`] = options.media === 'names' ? '' : bytesToBase64(await fs.readFile(join(dir, MEDIA_DIR, name)))
  }
  return files
}

/** One hash for the whole folder, to tell our own saves from someone else's changes. */
export function folderHash(files: ProjectFiles): string {
  return hashText(
    Object.keys(files)
      .sort()
      .map((k) => `${k}\u0000${files[k]}`)
      .join('\u0001')
  )
}

/**
 * Save a project as a folder. Only files whose contents changed are written
 * (each atomically), and flow files that no longer belong (a renamed or
 * deleted flow) are removed. project.json is written last, so a save that
 * fails part-way never leaves a project.json pointing at flows it doesn't have.
 */
export async function writeProjectFolder(
  dir: string,
  project: Project,
  options: { pruneMedia?: readonly string[] } = {}
): Promise<{ files: ProjectFiles; bytes: number }> {
  const next = splitProject(project)
  await fs.mkdir(join(dir, FLOWS_DIR), { recursive: true })
  let existing: ProjectFiles = {}
  try {
    existing = await readProjectFolder(dir, { media: 'names' })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
  const { write, remove } = planWrite(next, existing, options.pruneMedia)
  if (Object.keys(write).some(isMediaPath)) await fs.mkdir(join(dir, MEDIA_DIR), { recursive: true })
  if (Object.keys(write).some(isTranslationPath)) await fs.mkdir(join(dir, TRANSLATIONS_DIR), { recursive: true })
  // Flows and media first, project.json last.
  const order = Object.keys(write).sort((a, b) => (a === PROJECT_FILE ? 1 : b === PROJECT_FILE ? -1 : a < b ? -1 : 1))
  for (const path of order) await writeFileAtomic(join(dir, ...path.split('/')), isMediaPath(path) ? base64ToBytes(write[path]) : write[path])
  for (const path of remove) await fs.rm(join(dir, ...path.split('/')), { force: true })
  const bytes = Object.entries(next).reduce((n, [path, t]) => n + (isMediaPath(path) ? base64Size(t) : Buffer.byteLength(t, 'utf8')), 0)
  return { files: next, bytes }
}

/** What's in a folder chosen to save a new project into: only an existing Skein project (or nothing) may be overwritten. */
export async function folderIsUsable(dir: string): Promise<boolean> {
  try {
    const entries = await fs.readdir(dir)
    return entries.filter((e) => !e.startsWith('.')).every((e) => e === PROJECT_FILE || e === FLOWS_DIR || e === MEDIA_DIR || e === TRANSLATIONS_DIR)
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT'
  }
}
