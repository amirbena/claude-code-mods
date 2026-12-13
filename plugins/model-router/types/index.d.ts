export type Family = 'haiku' | 'sonnet' | 'opus' | 'fable'

export type Level = 'simple' | 'normal' | 'hard' | 'exceptional'

export type View = {
  running?: string
  task?: Level
  isKept?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'model-router': {
      routerEnabled: boolean
      baseline: Family
      ceiling: Family
      available: readonly Family[]
      view: View
    }
  }
}
