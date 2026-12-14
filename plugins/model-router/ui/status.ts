import { displayName, rank, short } from '../logic/models'
import type { Family, Models, View } from '../types'

/** The model last used, with the change from the one before: "Sonnet → Opus ↑". */
export function transition(previous: string | undefined, running: string): string {
  if (previous === undefined || short(previous) === short(running)) return displayName(running)
  const from = rank(previous)
  const to = rank(running)
  // A model of no known family has no direction.
  const arrow = from < 0 || to < 0 ? '' : to > from ? ' ↑' : ' ↓'

  return `${displayName(previous)} → ${displayName(running)}${arrow}`
}

export function statusText(isEnabled: boolean, { running, previous }: View): string {
  if (!isEnabled) return 'off'

  return running === undefined ? 'on' : `on · ${transition(previous, running)}`
}

type Details = {
  models: Models
  maxTokens: number
  /** Absent while the router is off. */
  session?: { approved: Family; baseline: Family; hasFable: boolean; view: View }
}

/** The reply to `/route` with no argument or `status`. */
export function routeDetails({ models, maxTokens, session }: Details): string {
  const details = session === undefined
    ? ['Model router is off.']
    : [
        `Model router is on, approved up to ${session.approved} (started at ${session.baseline}).`,
        session.view.running === undefined ? undefined : `Last used: ${short(session.view.running)}.`,
        session.view.task === undefined ? undefined : `Task: ${session.view.task}.`,
        session.view.isKept === true ? 'Downgrade blocked (cache).' : undefined,
      ]
  const fable = session?.hasFable === true ? `, exceptional: ${models.exceptional}` : ''
  details.push(
    `simple: ${models.simple}, normal: ${models.normal}, hard: ${models.hard}${fable}.`,
    `Main chat downgrades below ${maxTokens} context tokens.`,
  )

  return details.filter(part => part !== undefined).join(' ')
}
