/**
 * Showing project images: each one becomes an object URL the first time it's
 * shown, cached by content hash (the same bytes are one URL however many
 * entities use them), and all are released when the project closes.
 */
import { base64ToBytes } from '@shared/media'
import type { MediaItem } from '@shared/schema'

const urls = new Map<string, string>()

/** A URL for an image, or null when its bytes are missing (a file someone forgot to commit). */
export function mediaUrl(item: MediaItem | undefined): string | null {
  if (!item?.data) return null
  let url = urls.get(item.hash)
  if (!url) {
    url = URL.createObjectURL(new Blob([base64ToBytes(item.data) as Uint8Array<ArrayBuffer>], { type: item.type }))
    urls.set(item.hash, url)
  }
  return url
}

/** Let go of every cached image (the project closed, or another opened). */
export function releaseMediaUrls(): void {
  for (const url of urls.values()) URL.revokeObjectURL(url)
  urls.clear()
}
