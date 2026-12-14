import type { EngineInterface } from 'claude-code'

import { DAY_MS, NOTE_ERROR_CHARS } from '../constants/sessions'
import { blocker, fullReadBlocker, inactiveDays, isInactive } from '../logic/eligibility'
import { getSession, listSessions } from '../services/sessions'
import { readView, updateView } from '../state/view'
import type { Days, Found, Item, View } from '../types'
import { errorText } from '../utils/errors'

/** The sessions inactive for more than `days` days that may be touched, oldest first. */
export async function find($: EngineInterface, days: Days): Promise<Found> {
  const rows = await listSessions($)
  const self = (await getSession($, 'self')).sessionId
  const now = await $.clock.now()
  const cutoff = now - days * DAY_MS
  const eligible: Item[] = []
  const skipped: Record<string, number> = {}

  const old = rows.filter(row => row.sessionId !== self && !row.isArchived && isInactive(row, cutoff))
  for (const row of old) {
    let why = blocker(row, rows)
    if (!why) {
      const full = await getSession($, row.sessionId).catch(() => null)
      why = fullReadBlocker(row, full, cutoff)
    }
    if (why) skipped[why] = (skipped[why] ?? 0) + 1
    else eligible.push({ id: row.sessionId, title: row.title ?? 'Untitled session', days: inactiveDays(row, now) })
  }
  eligible.sort((a, b) => b.days - a.days)

  return { eligible, skipped }
}

export async function scan($: EngineInterface, change: Partial<View> = {}): Promise<void> {
  await updateView($, was => ({ ...was, note: '', ...change, phase: 'busy' }))
  const { days } = await readView($)
  try {
    const found = await find($, days)
    await updateView($, was => ({ ...was, ...found, phase: 'preview' }))
  } catch (error) {
    await showFailure($, error)
  }
}

/** Nothing stale stays on offer after a failed read. */
export async function showFailure($: EngineInterface, error: unknown, done = ''): Promise<void> {
  await updateView($, was => ({
    ...was,
    eligible: [],
    skipped: {},
    phase: 'preview',
    note: `${done}Could not read sessions (Claude Desktop only): ${errorText(error, NOTE_ERROR_CHARS)}`,
  }))
}
