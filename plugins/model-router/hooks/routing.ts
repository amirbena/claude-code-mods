import type { EngineInterface } from 'claude-code'

import { guardCache } from '../logic/cache-guard'
import { classify, taskLevel } from '../logic/classify'
import { fit, modelOf, wantedModel } from '../logic/models'
import { memory, readAvailable, readBaseline, updateView } from '../state/session'
import type { Models } from '../types'
import { show } from './activation'
import { allowed, approvedCeiling } from './escalation'

type Settings = { models: Models; maxTokens: number }

/**
 * Decides the model for a main-chat turn and keeps it in `memory.turn`. False
 * when routing stopped meanwhile: the picked model then runs as it is.
 */
export async function routeTurn(
  $: EngineInterface,
  { models, maxTokens }: Settings,
  turnId: string,
  current: string,
): Promise<boolean> {
  const asked = memory.run
  // An empty prompt is the engine continuing the same task.
  const found = memory.prompt === ''
    ? 'followup'
    : await classify($, memory.prompt, (await readAvailable($)).includes('fable'))
  memory.level = taskLevel(memory.level, found)
  // A newly classified task may ask again; a follow-up does not.
  if (found !== 'followup' && found !== undefined) memory.declined = undefined

  const families = await readAvailable($)
  const home = modelOf(models, await readBaseline($))
  const wanted = wantedModel(models, memory.level, home, current, families)
  const task = { level: memory.level ?? 'normal', text: memory.prompt }
  const target = await allowed($, models, wanted, task, asked)
  // Turned off while the dialog was up.
  if (asked !== memory.run) return false
  const cap = modelOf(models, await approvedCeiling($))

  const { model, isKept } = await guardCache($, { current, target, cap, maxTokens, approvedIds: memory.approvedIds })
  memory.turn = { id: turnId, model }
  const level = memory.level ?? 'normal'
  // Before the first request, what ran is the session's selected model.
  await updateView($, was => ({ previous: was.running ?? current, running: model ?? current, task: level, isKept }))
  await show($)

  return true
}

/** The model for a new subagent, undefined when routing stopped meanwhile. */
export async function routeSubagent(
  $: EngineInterface,
  models: Models,
  prompt: string,
  description: string,
): Promise<string | undefined> {
  const asked = memory.run
  const found = await classify($, prompt, (await readAvailable($)).includes('fable'))
  // A subagent has no earlier task to follow up on: unsure means the baseline.
  const level = found === 'followup' ? undefined : found
  const home = modelOf(models, await readBaseline($))
  const wanted = fit(models, level === undefined ? home : models[level], await readAvailable($))
  const model = await allowed($, models, wanted, { level: level ?? 'normal', text: description }, asked)

  return asked === memory.run ? model : undefined
}
