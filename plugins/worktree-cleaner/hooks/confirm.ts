import type { EngineInterface } from 'claude-code'

import { REMOVE_ERROR_CHARS } from '../constants/worktrees'
import { removeWorktree } from '../services/git'
import { readView, updateView } from '../state/view'
import { find, scan } from './scan'

/**
 * Removes what was previewed and still qualifies. The scan runs again first,
 * because worktrees may have changed since the preview; if it fails, nothing is
 * removed.
 */
export async function confirm($: EngineInterface): Promise<void> {
  const shown = await readView($)
  if (shown.phase !== 'confirm') return
  await updateView($, was => ({ ...was, phase: 'busy' }))

  const still = await find($).then(found => found.removable).catch(() => null)
  if (still === null) return scan($) // shows the failure instead of removing anything
  const targets = shown.removable.filter(entry => still.some(one => one.path === entry.path))
  let done = 0
  const failures: string[] = []
  for (const target of targets) {
    const failure = await removeWorktree($, target.repo, target.path)
    if (failure === null) done++
    else failures.push(`${target.label}: ${failure.trim().slice(0, REMOVE_ERROR_CHARS)}`)
  }
  const dropped = shown.removable.length - targets.length
  await scan(
    $,
    `Removed ${done} of ${shown.removable.length}.` +
      (dropped ? ` ${dropped} no longer qualified.` : '') +
      (failures.length ? ` ${failures.join('; ')}` : '') +
      ' Branches were kept.',
  )
}
