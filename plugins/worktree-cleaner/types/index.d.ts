export type Entry = { path: string; repo: string; label: string; detail: string }

export type View = {
  phase: 'busy' | 'preview' | 'confirm'
  isFailed: boolean
  removable: Entry[]
  protectedRows: Entry[]
  note: string
}

declare module 'claude-code' {
  interface PluginState {
    'worktree-cleaner': { view: View }
  }
}
