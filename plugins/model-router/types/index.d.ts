export type Family = 'haiku' | 'sonnet' | 'opus' | 'fable'

export type Level = 'simple' | 'normal' | 'hard' | 'exceptional'

export type View = {
  running?: string
  // What ran before the latest main-chat request, for the transition shown.
  previous?: string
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
