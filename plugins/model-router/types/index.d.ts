export type View = {
  running?: string
  task?: 'simple' | 'normal' | 'hard'
  isKept?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'model-router': { routerEnabled: boolean; view: View }
  }
}
