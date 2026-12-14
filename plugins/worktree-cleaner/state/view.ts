import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { View } from '../types'

const view = atom(
  { plugin: 'worktree-cleaner', key: 'view' } as const,
  { phase: 'preview', isFailed: false, removable: [], protectedRows: [], note: '' } as View,
)

export function readView($: EngineInterface) {
  return read($, view)
}

export async function updateView($: EngineInterface, change: (was: View) => View): Promise<void> {
  await update($, view, change)
}
