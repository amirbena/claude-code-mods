import { FAMILIES } from '../constants/models'
import type { Family } from '../types'
import { displayName, rank } from './models'

export type BaselineChoice = { question: string; choices: [label: string, family: Family][] }

/**
 * What to ask about the highest model the router may use without asking, or the
 * family itself when there is nothing to choose between.
 */
export function baselineChoice(current: string, families: readonly Family[]): BaselineChoice | Family {
  const at = rank(current)
  const own = FAMILIES[at]
  if (own === undefined) {
    return {
      question: 'The current model could not be identified. Which model may the router use without asking?',
      choices: families.map(family => [displayName(family), family]),
    }
  }
  const up = FAMILIES[at + 1]
  const upgrade = up !== undefined && families.includes(up) ? up : undefined
  // Nothing to choose between: the current model is the baseline.
  if (own === 'fable' || (own === 'opus' && upgrade === undefined)) return own
  const choices: BaselineChoice['choices'] = [[`Stay on ${displayName(own)}`, own]]
  if (upgrade !== undefined) choices.push([`Upgrade to ${displayName(upgrade)}`, upgrade])

  return { question: `This session is on ${displayName(own)}. Which model may the router use without asking?`, choices }
}
