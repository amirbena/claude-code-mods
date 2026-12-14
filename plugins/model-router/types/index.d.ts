export type Family = 'haiku' | 'sonnet' | 'opus' | 'fable'

export type Level = 'simple' | 'normal' | 'hard' | 'exceptional'

export type View = {
  running?: string
  // What ran before the latest main-chat request, for the transition shown.
  previous?: string
  task?: Level
  isKept?: boolean
}

/** The configured model for each level. */
export type Models = Record<Level, string>

/** What is being routed, as the escalation dialog describes it. */
export type Task = { level: Level; text: string }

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
