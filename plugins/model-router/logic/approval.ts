import type { Family } from '../types'
import { rank } from './models'

/** An unknown model id cannot be ranked, so it counts as above the ceiling. */
export function isAbove(model: string, cap: string, approvedIds: ReadonlySet<string>): boolean {
  return !approvedIds.has(model) && (rank(model) < 0 || rank(model) > rank(cap))
}

/** The stored ceiling, or one raised since this dispatch read the state. */
export function higherCeiling(stored: Family, raised: Family | undefined): Family {
  return raised !== undefined && rank(raised) > rank(stored) ? raised : stored
}

/** Whether this model, or one at or below its rank, was already turned down. */
export function isDeclined(model: string, declined: number | undefined): boolean {
  return declined !== undefined && rank(model) >= declined
}

/** The lowest rank turned down so far. An unranked model leaves it as it was. */
export function lowestDeclined(declined: number | undefined, model: string): number | undefined {
  const at = rank(model)

  return at < 0 ? declined : Math.min(declined ?? at, at)
}
