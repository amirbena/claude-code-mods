import type { EngineInterface } from 'claude-code'

import { FAMILIES } from '../constants/models'
import { answers, offeredModels, organizationAllowlist } from '../services/models'
import type { Family } from '../types'
import { rank } from './models'

/**
 * The families the organization allows. Fable also has to be offered by
 * `/model` and to answer, unless the session is already running on it.
 */
export async function detect($: EngineInterface, current: string, fable: string): Promise<readonly Family[]> {
  const allow = await organizationAllowlist($)
  const isAllowed = (family: Family): boolean =>
    !Array.isArray(allow) || allow.length === 0 || allow.some(entry => String(entry).includes(family))
  const found = FAMILIES.filter(family => family !== 'fable' && isAllowed(family))
  if (rank(current) === FAMILIES.indexOf('fable')) return [...found, 'fable']
  if (!isAllowed('fable')) return found
  if ((await offeredModels($)).includes('fable') && (await answers($, fable))) return [...found, 'fable']

  return found
}
