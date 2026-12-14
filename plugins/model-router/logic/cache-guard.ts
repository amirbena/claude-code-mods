import type { EngineInterface } from 'claude-code'

import { contextTokens } from '../services/models'
import { isAbove } from './approval'
import { rank } from './models'

type Request = {
  /** The session's selected model. */
  current: string
  target: string
  cap: string
  maxTokens: number
  approvedIds: ReadonlySet<string>
}

/**
 * The model the main chat runs on, undefined to leave the session's. A long chat
 * is not downgraded, to keep its cache (`isKept`), but the cache never justifies
 * staying above the ceiling.
 */
export async function guardCache($: EngineInterface, request: Request): Promise<{ model?: string; isKept: boolean }> {
  const { current, target, cap, maxTokens, approvedIds } = request
  const from = rank(current)
  const to = rank(target)
  if (from >= 0 && to < 0) return { model: target, isKept: false }
  if (from < 0 || to < 0 || to === from) return { isKept: false }

  // What would run with no saving: the session's model, held to the ceiling.
  const isCapped = isAbove(current, cap, approvedIds) && !isAbove(target, cap, approvedIds)
  const held = isCapped ? cap : current
  if (to >= rank(held)) return { model: target, isKept: false }
  if ((await contextTokens($)) <= maxTokens) return { model: target, isKept: false }

  return { model: isCapped ? cap : undefined, isKept: true }
}
