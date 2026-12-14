import type { EngineInterface } from 'claude-code'

const MAX_SAVED_BYTES = 4 * 1024 * 1024 // the most one $.fs.read returns

/** `<config>/projects/<project>/<this session>/tool-results/<file>`, and nothing else. */
function isSavedOutput(path: string, sessionId: string): boolean {
  const parts = path.split(/[\\/]/)
  const [projects, , id, folder, file] = parts.slice(-5)
  return (
    /^(\/|[A-Za-z]:[\\/])/.test(path) &&
    !parts.includes('..') &&
    projects === 'projects' &&
    id === sessionId &&
    folder === 'tool-results' &&
    /\.(txt|json)$/.test(file ?? '')
  )
}

/** Reads a reply the runtime saved to disk. Throws unless it is a regular file of this session. */
export async function readSavedOutput($: EngineInterface, name: string, path: string): Promise<string> {
  const fail = (why: string) => new Error(`${name}: output too large, and the saved copy ${why}`)
  const sessionId = await $.session.id()
  if (!isSavedOutput(path, sessionId)) throw fail('is not in this session\'s tool-results folder')
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => null)
  if (!stat) throw fail('cannot be found')
  if (stat.kind !== 'file' || stat.isLink || !isSavedOutput(stat.realPath ?? '', sessionId))
    throw fail('is not a regular file there')
  if (stat.size > MAX_SAVED_BYTES) throw fail('is over 4 MiB')
  return $.fs.read(path).catch(() => {
    throw fail('cannot be read')
  })
}
