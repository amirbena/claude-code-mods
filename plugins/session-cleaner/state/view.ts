import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { DEFAULT_CHOICE } from '../constants/sessions'
import type { View } from '../types'

const view = atom({ plugin: 'session-cleaner', key: 'view' } as const, {
  ...DEFAULT_CHOICE,
  phase: 'preview',
  eligible: [],
  skipped: {},
  note: '',
} as View)

/** The ids confirmed for deletion and not yet used by a delete call. */
const pendingDelete = atom(
  { plugin: 'session-cleaner', key: 'pendingDelete' } as const,
  [] as string[],
)

export function readView($: EngineInterface) {
  return read($, view)
}

export async function updateView($: EngineInterface, change: (was: View) => View): Promise<void> {
  await update($, view, change)
}

export function readPendingDelete($: EngineInterface) {
  return read($, pendingDelete)
}

export async function setPendingDelete($: EngineInterface, ids: string[]): Promise<void> {
  await update($, pendingDelete, () => ids)
}
