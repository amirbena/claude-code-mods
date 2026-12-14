export type Entry = { path: string; repo: string; label: string; detail: string }

export type Scan = { removable: Entry[]; protectedRows: Entry[] }

export type View = Scan & {
  phase: 'busy' | 'preview' | 'confirm'
  isFailed: boolean
  note: string
}

/** The fields of a session the mod reads. `get_session` returns more than `list_sessions`. */
export type Session = {
  sessionId: string
  title?: string
  cwd?: string
  originCwd?: string
  worktreePath?: string
  isRemote?: boolean
  isRunning?: boolean
  isArchived?: boolean
  pinned?: boolean
  state?: string
  nestedUnder?: string
  startedBy?: string
  lastActivityAt?: string
}

/** One record of `git worktree list --porcelain`. */
export type Worktree = { path: string; branch?: string; head?: string; isLocked: boolean; isPrunable: boolean }

declare module 'claude-code' {
  interface PluginState {
    'worktree-cleaner': { view: View }
  }
}
