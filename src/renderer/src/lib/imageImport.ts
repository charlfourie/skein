/**
 * Turning dropped, pasted or picked files into media entries.
 *
 * In a project folder an image is kept as it came. A single .skein.json carries
 * its images inside the file, so there they're scaled down to 1024 px on the long
 * side and saved as WebP, to keep the file a sensible size.
 */
import { newId } from '@shared/ids'
import { createImageItem, IMAGE_TYPES, isImageType } from '@shared/media'
import { isFolderProjectPath } from '@shared/projectFiles'
import type { MediaItem } from '@shared/schema'
import { useProjectStore } from '../store/projectStore'

/** Longest side of an image kept inside a single-file project. */
export const SINGLE_FILE_MAX_SIDE = 1024

/** What the file picker offers. */
export const IMAGE_ACCEPT = Object.keys(IMAGE_TYPES).join(',')

/** Whether this project keeps its images inside one file (so new ones are scaled down). */
export function keepsImagesInFile(): boolean {
  const { filePath } = useProjectStore.getState()
  return filePath ? !isFolderProjectPath(filePath) : !window.api.supportsFolders
}

export interface ImportResult {
  items: MediaItem[]
  /** Files that weren't images Skein can use, by name. */
  skipped: string[]
}

/** Read image files into media entries. Anything that isn't a PNG, JPEG, WebP or GIF is skipped. */
export async function importImages(files: Iterable<File>): Promise<ImportResult> {
  const shrink = keepsImagesInFile()
  const items: MediaItem[] = []
  const skipped: string[] = []
  for (const file of files) {
    if (!isImageType(file.type)) {
      skipped.push(file.name || 'a pasted file')
      continue
    }
    try {
      items.push(await readImage(file, shrink))
    } catch {
      skipped.push(file.name || 'a pasted image')
    }
  }
  return { items, skipped }
}

/** Image files on a drop or paste (clipboard images often arrive without a name). */
export function imageFiles(data: DataTransfer | null): File[] {
  if (!data) return []
  return [...data.files].filter((f) => f.type.startsWith('image/'))
}

async function readImage(file: File, shrink: boolean): Promise<MediaItem> {
  const name = file.name && file.name !== 'image.png' ? file.name : 'Pasted image'
  const bitmap = await createImageBitmap(file)
  try {
    const { width, height } = bitmap
    if (shrink && (Math.max(width, height) > SINGLE_FILE_MAX_SIDE || file.size > 400_000)) {
      const smaller = await reencode(bitmap)
      if (smaller && (smaller.width < width || smaller.blob.size < file.size)) {
        return createImageItem({
          id: newId(),
          name,
          type: smaller.blob.type,
          width: smaller.width,
          height: smaller.height,
          bytes: new Uint8Array(await smaller.blob.arrayBuffer())
        })
      }
    }
    return createImageItem({ id: newId(), name, type: file.type, width, height, bytes: new Uint8Array(await file.arrayBuffer()) })
  } finally {
    bitmap.close()
  }
}

/** Scale down to fit SINGLE_FILE_MAX_SIDE and save as WebP (or PNG where the browser can't write WebP). */
async function reencode(bitmap: ImageBitmap): Promise<{ blob: Blob; width: number; height: number } | null> {
  const scale = Math.min(1, SINGLE_FILE_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
  if (!blob || !isImageType(blob.type)) return null
  return { blob, width, height }
}
