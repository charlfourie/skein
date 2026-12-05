/**
 * Export a project for game engines from the command line (for build pipelines).
 *
 *   npm run export -- <project.skein.json | Project.skein folder> out/game.json [--compact] [--no-source] [--include-media]
 *
 * --include-media writes the entities' portraits and images to out/media/, at the
 * paths the export names (files already there are left alone).
 *
 * Exits with status 1 if the project has errors, unless --allow-errors is given.
 */
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { buildExport, serializeExport } from '../src/shared/export/build'
import { exportMedia } from '../src/shared/export/media'
import { base64ToBytes } from '../src/shared/media'
import { loadProject } from './loadProject'

const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith('--')))
const [input, output] = args.filter((a) => !a.startsWith('--'))
if (!input || !output) {
  console.error('Usage: npm run export -- <project.skein.json | Project.skein> <out.json> [--compact] [--no-source] [--include-media] [--allow-errors]')
  process.exit(2)
}

async function main(): Promise<void> {
  const project = await loadProject(input)
  const { file, problems } = buildExport(project, { includeSource: !flags.has('--no-source') })
  for (const p of problems) console[p.level === 'error' ? 'error' : 'warn'](`${p.level}: ${p.message}`)
  const errors = problems.filter((p) => p.level === 'error').length
  if (errors && !flags.has('--allow-errors')) {
    console.error(`${errors} error(s); not exported. Fix them, or pass --allow-errors.`)
    process.exit(1)
  }

  const text = serializeExport(file, flags.has('--compact'))
  mkdirSync(dirname(output), { recursive: true })
  let images = 0
  if (flags.has('--include-media')) {
    const media = exportMedia(project)
    for (const path of media.missing) console.warn(`warning: ${path} is missing from the project, so it wasn't copied.`)
    for (const [path, data] of Object.entries(media.files)) {
      const target = join(dirname(output), ...path.split('/'))
      if (existsSync(target)) continue // named after its content: already the same bytes
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, base64ToBytes(data))
      images++
    }
  }
  // The export last, so a run that stops part-way never points at images it doesn't have.
  writeFileSync(output, text)
  if (images) console.log(`Wrote ${images} image(s) to ${join(dirname(output), 'media')}`)
  console.log(`Exported ${Object.keys(file.flows).length} flows, ${Object.keys(file.entities).length} entities → ${output} (${(text.length / 1024).toFixed(1)} KB)`)
}

void main()
