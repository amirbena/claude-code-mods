import type { EngineInterface } from 'claude-code'

const CLASSIFIER_MODEL = 'haiku'
const CLASSIFIER_INPUT_CHARS = 4000
const CLASSIFIER_MAX_TOKENS = 10
const CLASSIFIER_TIMEOUT_MS = 5000
const PROBE_MAX_TOKENS = 16
const PROBE_TIMEOUT_MS = 10000

/** The classifier's raw reply, undefined when it gave none. */
export async function askClassifier($: EngineInterface, system: string, task: string): Promise<string | undefined> {
  try {
    const reply = await $.model.complete({
      model: CLASSIFIER_MODEL,
      system,
      prompt: `<task>\n${task.slice(0, CLASSIFIER_INPUT_CHARS)}\n</task>`,
      maxTokens: CLASSIFIER_MAX_TOKENS,
      timeoutMs: CLASSIFIER_TIMEOUT_MS,
    })

    return reply.isAnswered ? reply.text : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether a one-off call to the model is answered. A listed alias can still be
 * refused by the account, so the list alone is not proof.
 */
export async function answers($: EngineInterface, model: string): Promise<boolean> {
  try {
    const reply = await $.model.complete({
      model,
      prompt: 'Reply with: ok',
      maxTokens: PROBE_MAX_TOKENS,
      timeoutMs: PROBE_TIMEOUT_MS,
    })

    return reply.isAnswered || reply.reason === 'empty-reply'
  } catch {
    return false
  }
}

/** The `availableModels` setting, undefined when it cannot be read. */
export async function organizationAllowlist($: EngineInterface): Promise<unknown> {
  try {
    return await $.settings.read({ key: 'availableModels' })
  } catch {
    return undefined
  }
}

/** What `/model` offers, empty when there is no way to tell. */
export async function offeredModels($: EngineInterface): Promise<readonly string[]> {
  try {
    const row = (await $.config.list()).find(one => one.key === 'model')

    return row?.options ?? []
  } catch {
    return []
  }
}

/** The session's selected model, empty when it cannot be identified. */
export async function sessionModel($: EngineInterface): Promise<string> {
  try {
    return await $.session.model()
  } catch {
    return ''
  }
}

export async function contextTokens($: EngineInterface): Promise<number> {
  const { context } = await $.session.usage()

  return context.tokens ?? 0
}
