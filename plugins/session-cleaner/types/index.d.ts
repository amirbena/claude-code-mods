export type Item = { id: string; title: string; days: number }

export type View = {
  days: 7 | 14 | 30
  mode: 'archive' | 'delete'
  phase: 'busy' | 'preview' | 'confirm'
  eligible: Item[]
  skipped: Record<string, number>
  note: string
}

declare module 'claude-code' {
  interface PluginState {
    'session-cleaner': { view: View; pendingDelete: string[] }
  }
}
