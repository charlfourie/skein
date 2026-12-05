/**
 * Helpers for tests only (nothing in the app imports this).
 */
import type { Project } from './schema'

/** A project with its pictures taken off (works on parsed projects): for tests that start from a demo and add their own. */
export function withoutPictures(project: Project): Project {
  delete project.media
  for (const e of Object.values(project.entities)) {
    delete e.portraitId
    delete e.portraitFocus
    delete e.imageIds
  }
  return project
}
