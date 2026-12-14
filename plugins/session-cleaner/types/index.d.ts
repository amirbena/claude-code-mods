export type Days = 7 | 14 | 30

export type Mode = 'archive' | 'delete'

export type Item = { id: string; title: string; days: number }

/** The fields of a session the mod reads. `get_session` returns more than `list_sessions`. */
export type Session = {
  sessionId: string
  title?: string
  cwd?: string
  originCwd?: string
  branch?: string
  worktreePath?: string
  worktreeName?: string
  isRemote?: boolean
  isRunning?: boolean
  isArchived?: boolean
  pinned?: boolean
  state?: string
  nestedUnder?: string
  startedBy?: string
  lastActivityAt?: string
}

/** What a scan offers and why it left the rest out. */
export type Found = { eligible: Item[]; skipped: Record<string, number> }

export type View = Found & {
  days: Days
  mode: Mode
  phase: 'busy' | 'preview' | 'confirm'
  note: string
}

declare module 'claude-code' {
  interface PluginState {
    'session-cleaner': { view: View; pendingDelete: string[] }
  }
}
