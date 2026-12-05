/**
 * Media (format 9): images that belong to the project, kept in one library
 * (`project.media`) and referred to by id from entities.
 *
 * In memory every entry carries its bytes as base64 (`data`), so undo, the
 * recovery copy and copy and paste need nothing special. On disk:
 *
 *  - a single .skein.json keeps `data` inside the entry;
 *  - a project folder writes the bytes to `media/<name>.<hash>.<ext>` and keeps
 *    only the entry in project.json (see projectFiles.ts).
 *
 * A file's name ends in the start of its content hash, so the same image added
 * twice is one file, two people adding different images never clash, and
 * renaming an image in Skein never renames its file.
 */
import type { MediaItem, Project } from './schema'

export const MEDIA_DIR = 'media'

/** Image types Skein accepts. SVG is left out: it can carry scripts. */
export const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
}

/** How many hex characters of the hash go in a file name. */
const HASH_IN_NAME = 8

/** What a media file's path must look like: one file directly inside media/. */
export const MEDIA_FILE_PATTERN = /^media\/[a-z0-9][a-z0-9._-]*$/

export function isImageType(type: string): boolean {
  return type in IMAGE_TYPES
}

/** "Pip, smiling" + "3f9a2c71…" + image/webp → "media/pip-smiling.3f9a2c71.webp" */
export function mediaFileName(name: string, hash: string, type: string): string {
  const slug =
    name
      .replace(/\.[a-z0-9]{2,5}$/i, '') // "pip.png" → "pip"
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/-+$/, '') || 'image'
  const short = hash.toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, HASH_IN_NAME) || '0'
  return `${MEDIA_DIR}/${slug}.${short}.${IMAGE_TYPES[type] ?? 'bin'}`
}

/** sha-256 of the bytes, as lowercase hex. Works in the browser and in Node. */
export async function hashBytes(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** How many bytes a base64 string holds, without decoding it. */
export function base64Size(base64: string): number {
  const pad = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((base64.length * 3) / 4) - pad)
}

export interface NewImage {
  id: string
  name: string
  type: string
  width: number
  height: number
  bytes: Uint8Array
}

/** A media entry for an image, with its hash, file name and bytes filled in. */
export async function createImageItem(image: NewImage): Promise<MediaItem> {
  if (!isImageType(image.type)) throw new Error(`Skein can't use ${image.type || 'this kind of file'} as an image. Use PNG, JPEG, WebP or GIF.`)
  const hash = await hashBytes(image.bytes)
  return {
    id: image.id,
    name: image.name,
    kind: 'image',
    file: mediaFileName(image.name, hash, image.type),
    type: image.type,
    width: Math.round(image.width),
    height: Math.round(image.height),
    hash,
    data: bytesToBase64(image.bytes)
  }
}

/** The entry already holding exactly these bytes, if any (so an image added twice is stored once). */
export function findMediaByHash(project: Pick<Project, 'media'>, hash: string): MediaItem | undefined {
  return Object.values(project.media ?? {}).find((m) => m.hash === hash)
}

/** Every media id an entity points at: its portrait, then its images. */
export function entityMediaIds(entity: { portraitId?: string; imageIds?: string[] }): string[] {
  return [...(entity.portraitId ? [entity.portraitId] : []), ...(entity.imageIds ?? [])]
}

/** A single image this big (in a project folder) is worth a warning. */
export const LARGE_IMAGE_BYTES = 2 * 1024 * 1024
/** Images embedded in one .skein.json, together, past this are worth a warning. */
export const LARGE_EMBEDDED_BYTES = 5 * 1024 * 1024

/** Media entries no entity points at, in name order. */
export function unusedMedia(project: Pick<Project, 'media' | 'entities'>): MediaItem[] {
  const used = new Set(Object.values(project.entities).flatMap(entityMediaIds))
  return Object.values(project.media ?? {})
    .filter((m) => !used.has(m.id))
    .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
}

/**
 * Take the unused entries out of the library (works on Immer drafts). Returns
 * their files, so a project folder can delete them on its next save, unless an
 * entry still using the same file remains.
 */
export function removeUnusedMedia(project: Project): string[] {
  const doomed = unusedMedia(project)
  for (const m of doomed) delete project.media![m.id]
  const kept = new Set(Object.values(project.media ?? {}).map((m) => m.file))
  if (project.media && Object.keys(project.media).length === 0) delete project.media
  return [...new Set(doomed.map((m) => m.file))].filter((f) => !kept.has(f)).sort()
}

/** "3.4 MB", "820 KB" */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
