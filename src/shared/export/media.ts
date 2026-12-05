/**
 * The image files a game export refers to (Include media). The export names
 * each picture by a path relative to itself ("media/pip.3f9a2c71.webp"); these
 * are the bytes to put at those paths.
 */
import { entityMediaIds } from '../media'
import type { Project } from '../schema'

export interface ExportMedia {
  /** Path relative to the export → the file's bytes as base64, in path order. */
  files: Record<string, string>
  /** Paths the export refers to whose bytes aren't in the project (a file left out of a commit). */
  missing: string[]
}

/** Every image an exported entity uses (entities without a template aren't exported, so neither are theirs). */
export function exportMedia(project: Project): ExportMedia {
  const files: Record<string, string> = {}
  const missing = new Set<string>()
  for (const e of Object.values(project.entities)) {
    if (!project.templates[e.templateId]) continue
    for (const id of entityMediaIds(e)) {
      const item = project.media?.[id]
      if (!item) continue
      if (item.data === undefined) missing.add(item.file)
      else files[item.file] = item.data
    }
  }
  const sorted = Object.fromEntries(Object.keys(files).sort().map((k) => [k, files[k]]))
  return { files: sorted, missing: [...missing].filter((f) => !(f in sorted)).sort() }
}
