import type { Register } from 'claude-code'

import { ROUTED_AGENTS } from '../constants/models'
import { memory, readAvailable, readBaseline, readEnabled, readView, updateView } from '../state/session'
import type { Models } from '../types'
import { footer } from '../ui/footer'
import { routeDetails } from '../ui/status'
import { disable, enable, show } from './activation'
import { approvedCeiling } from './escalation'
import { routeSubagent, routeTurn } from './routing'

export const register: Register = (on, options) => {
  const models: Models = {
    simple: String(options.simpleModel ?? 'haiku'),
    normal: String(options.normalModel ?? 'sonnet'),
    hard: String(options.hardModel ?? 'opus'),
    exceptional: String(options.exceptionalModel ?? 'fable'),
  }
  const maxTokens = Number(options.downgradeMaxTokens ?? 60000)

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'route', description: 'Model router: on, off, or status' })
    await show($)

    return next(e)
  })

  // `/clear` and resume start another session in this process, with no session.start.
  on('session.end', async ($, e, next) => {
    await disable($)

    return next(e)
  })

  // The desktop app often attaches after the session has started.
  on('session.attach', async ($, e, next) => {
    const attached = await next(e)
    await show($)

    return attached
  })

  // The line under the prompt. The terminal keeps its status line instead.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)

    const elements = $.ui.resolve(e)
    const isEnabled = await readEnabled($)
    const view = await readView($)
    const onToggle = () => (isEnabled ? disable($) : enable($, models.exceptional))

    return footer(elements, { isEnabled, view, onToggle }, await next(e))
  })

  on('command.run', { command: 'route' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg === 'on') await enable($, models.exceptional)
    if (arg === 'off') await disable($)
    const isEnabled = await readEnabled($)
    // Switching is only confirmed; the details are for asking about.
    if (arg === 'on' || arg === 'off') return { text: `Model router is ${isEnabled ? 'on' : 'off'}.` }

    const session = isEnabled
      ? {
          hasFable: (await readAvailable($)).includes('fable'),
          view: await readView($),
          approved: await approvedCeiling($),
          baseline: await readBaseline($),
        }
      : undefined

    return { text: routeDetails({ models, maxTokens, session }) }
  })

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) memory.prompt = e.text.trim()

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    // Off: the picked model runs as it is, and nothing of the router's is kept.
    if (e.agentId !== undefined || !(await readEnabled($))) {
      return yield* next(e)
    }

    // Decided once, on the turn's first request, and held for the rest.
    if (memory.turn?.id !== e.turnId && !(await routeTurn($, { models, maxTokens }, e.turnId, e.model))) {
      return yield* next(e)
    }

    const model = memory.turn?.model
    const done = yield* next(model === undefined ? e : { ...e, model })
    // The API's own account of which model answered.
    const answered = done.usage?.model
    if (answered !== undefined && answered !== (await readView($)).running) {
      await updateView($, was => ({ ...was, running: answered }))
      await show($)
    }

    return done
  })

  // A subagent starts with an empty cache, so it is routed in both directions.
  on('agent.spawn', async ($, e, next) => {
    // A model already named was chosen on purpose.
    if (e.model !== undefined || !ROUTED_AGENTS.includes(e.subagentType) || !(await readEnabled($))) {
      return next(e)
    }
    const model = await routeSubagent($, models, e.prompt, e.description)

    return next(model === undefined ? e : { ...e, model })
  })
}
