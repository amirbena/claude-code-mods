import type { EngineInterface } from 'claude-code'

import { FAMILIES } from '../constants/models'
import { higherCeiling, isAbove, isDeclined, lowestDeclined } from '../logic/approval'
import { modelOf, rank } from '../logic/models'
import { memory, readCeiling, writeCeiling } from '../state/session'
import type { Family, Models, Task } from '../types'
import { approvesEscalation } from '../ui/dialogs'

/** The session ceiling, including an approval this dispatch cannot see in `$.state`. */
export async function approvedCeiling($: EngineInterface): Promise<Family> {
  return higherCeiling(await readCeiling($), memory.raised)
}

/** Asks, then raises the ceiling or remembers the refusal. */
async function approve($: EngineInterface, model: string, cap: Family, task: Task, asked: number): Promise<void> {
  const isApproved = await approvesEscalation($, model, cap, task)
  if (asked !== memory.run) return
  const family = FAMILIES[rank(model)]
  if (!isApproved) memory.declined = lowestDeclined(memory.declined, model)
  else if (family === undefined) memory.approvedIds.add(model)
  else {
    memory.raised = family
    await writeCeiling($, family)
  }
}

async function decide($: EngineInterface, models: Models, wanted: string, task: Task, asked: number): Promise<string> {
  const cap = await approvedCeiling($)
  if (!isAbove(wanted, cap, memory.approvedIds)) return wanted
  // Nothing is asked for a request the router was turned off under.
  if (asked !== memory.run || isDeclined(wanted, memory.declined)) return modelOf(models, cap)
  await approve($, wanted, cap, task, asked)
  const now = await approvedCeiling($)

  return isAbove(wanted, now, memory.approvedIds) ? modelOf(models, now) : wanted
}

/** `wanted`, or the ceiling's model when `wanted` is above it and not approved. */
export async function allowed($: EngineInterface, models: Models, wanted: string, task: Task, asked: number): Promise<string> {
  // Within the ceiling nothing waits for a dialog that may be up.
  if (!isAbove(wanted, await approvedCeiling($), memory.approvedIds)) return wanted
  // Each decision waits for the one before, so it sees what that one approved.
  const mine = memory.queue.then(() => decide($, models, wanted, task, asked))
  memory.queue = mine.catch(() => {})

  return mine
}
