import type { EngineInterface } from 'claude-code'

import { ACTION_ERROR_CHARS, API_PREFIX, BATCH_SIZE } from '../constants/sessions'
import { archiveSession, listSessions } from '../services/sessions'
import { readView, setPendingDelete, updateView } from '../state/view'
import type { Days } from '../types'
import { errorText } from '../utils/errors'
import { find, scan, showFailure } from './scan'

/**
 * Deletion goes through the model, so that the app shows its own approval card.
 * The tool.call guard holds the call to `ids`.
 */
async function requestDelete($: EngineInterface, ids: string[], changed: string): Promise<void> {
  await setPendingDelete($, ids)
  await updateView($, was => ({
    ...was,
    phase: 'preview',
    eligible: [],
    skipped: {},
    note: `Asked Claude to delete ${ids.length}. Approve or decline on the app's card, then rescan.${changed}`,
  }))
  await $.prompt.submit({
    asUser: true,
    text:
      `I confirmed deletion in the session-cleaner pane. Call ${API_PREFIX}delete_session once ` +
      `with exactly these session_ids and do not set force_worktree_cleanup: ` +
      `${JSON.stringify(ids)}. Then report what was deleted and skipped.`,
  })
}

/** Archives, then counts what the list really shows as archived. */
async function archive($: EngineInterface, ids: string[], days: Days, changed: string): Promise<void> {
  let failure = ''
  for (const id of ids) {
    await archiveSession($, id, `Inactive for more than ${days} days`).catch(
      error => (failure = errorText(error, ACTION_ERROR_CHARS)),
    )
  }
  const rows = await listSessions($).catch(async error => {
    await showFailure($, error, `Asked to archive ${ids.length}, but the result could not be checked. `)
    return null
  })
  if (!rows) return
  const left = new Set(rows.filter(row => !row.isArchived).map(row => row.sessionId))
  const done = ids.filter(id => !left.has(id)).length
  await scan($, {
    note:
      `Archived ${done} of ${ids.length}.${changed}` +
      (done < ids.length && failure ? ` ${failure}` : ''),
  })
}

/**
 * Acts on the previewed batch. The scan runs again first, because sessions may
 * have changed since the preview; if it fails, nothing is changed.
 */
export async function confirm($: EngineInterface): Promise<void> {
  const shown = await readView($)
  if (shown.phase !== 'confirm') return
  const previewed = shown.eligible.slice(0, BATCH_SIZE).map(item => item.id)
  await updateView($, was => ({ ...was, phase: 'busy' }))

  const found = await find($, shown.days).catch(async error => {
    await showFailure($, error, 'Nothing was changed. ')
    return null
  })
  if (!found) return
  const ids = previewed.filter(id => found.eligible.some(item => item.id === id))
  const dropped = previewed.length - ids.length
  const changed = dropped ? ` ${dropped} no longer qualified.` : ''

  if (ids.length === 0) return scan($, { note: `Nothing to do.${changed}` })
  if (shown.mode === 'delete') return requestDelete($, ids, changed)
  return archive($, ids, shown.days, changed)
}
