import type { Family } from '../types'

// The hierarchy, cheapest first. A model's rank is its place here.
export const FAMILIES: readonly Family[] = ['haiku', 'sonnet', 'opus', 'fable']

// Agent types with no model of their own worth keeping.
export const ROUTED_AGENTS = ['general-purpose', 'claude', 'Explore', 'Plan']
