import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

const SONNET = 'claude-sonnet-5-5'
const SONNET_BASE = 'Sonnet — Balanced'
const OPUS_BASE = 'Opus — Quality first'
const SPAWN = { tool_use_id: 'u', prompt: 'list the files', description: 'list', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5' }

// Stands for the engine. The classifier gives `answers` in order; `null` fails.
// `choices` answers the dialogs in order; `null` dismisses one. Left empty, it
// picks the Sonnet baseline and approves any escalation.
function engine(on: On, answers: (string | null)[], tokens = 1000, desktop = false, answeredBy?: string, choices: (string | null)[] = []) {
  const dialogs: string[] = []
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const { question } = e.questions[0]!
    dialogs.push(question)
    const fallback = question.startsWith('Enable') ? SONNET_BASE : 'Approve'
    const choice = choices.length === 0 ? fallback : choices.shift()

    return choice == null ? { deny: 'dismissed' } : ({ result: { questions: e.questions, answers: { [question]: choice } } } as never)
  })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine hint</Text>
  })
  const sent: string[] = []
  const asked: string[] = []
  const instructions: string[] = []
  const lines: (string | undefined)[] = []
  on('model.complete', (_, e) => {
    asked.push(e.prompt)
    instructions.push(String(e.system))
    const text = answers.shift()

    return { value: (text == null ? { isAnswered: false, reason: 'empty-reply' } : { isAnswered: true, text }) as never }
  })
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens, window: 200000 }, rateLimits: [] } }))
  on('ui.status', (_, e) => {
    lines.push(e.text)

    return { value: undefined }
  })
  const opened: unknown[] = []
  on('session.surfaces', () => ({ value: desktop ? ['desktop'] : ['terminal'] }))
  on('ui.open', (_, e) => {
    opened.push(e)

    return { value: { isPlaced: true } }
  })
  on('command.register', () => ({ value: { command: 'route' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    sent.push(e.model)

    const usage = answeredBy === undefined ? null : { model: answeredBy }

    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  on('agent.spawn', (_, e) => ({ model: e.model ?? 'inherited' }))

  return { sent, asked, instructions, lines, opened, dialogs }
}

const route = ($: Engine, args: string) =>
  $.command.run({ command: 'route', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false } } as never)

async function run($: Engine, text: string, model = SONNET) {
  const turnId = `t-${Math.random()}`
  await $.turn.start({ turnId, text })
  const stream = $.turn.step({ turnId, index: 0, model, messageCount: 1 })
  for await (const _ of stream) void _
}

test('a short mechanical task is classified and goes to haiku', async ($, on) => {
  const { sent, asked } = engine(on, ['simple'])
  await route($, 'on')
  await run($, 'git status')
  expect(asked.length).toBe(1)
  expect(sent).toEqual(['haiku'])
})

test('normal work stays on sonnet', async ($, on) => {
  const { sent } = engine(on, ['normal'])
  await route($, 'on')
  await run($, 'add a retry to the client')
  expect(sent).toEqual([SONNET])
})

test('a follow-up inherits a hard task', async ($, on) => {
  const { sent } = engine(on, ['hard', 'followup'])
  await route($, 'on')
  await run($, 'find why the two services disagree')
  await run($, 'fix it')
  expect(sent).toEqual(['opus', 'opus'])
})

test('a follow-up with no earlier task is normal', async ($, on) => {
  const { sent } = engine(on, ['followup'])
  await route($, 'on')
  await run($, 'do it')
  expect(sent).toEqual([SONNET])
})

test('a follow-up to a simple task goes back to sonnet', async ($, on) => {
  const { sent } = engine(on, ['simple', 'followup'])
  await route($, 'on')
  await run($, 'git status')
  await run($, 'fix it')
  expect(sent).toEqual(['haiku', SONNET])
})

test('a failed or unreadable classification never goes to haiku', async ($, on) => {
  const { sent } = engine(on, ['simple', null, 'maybe simple'])
  await route($, 'on')
  await run($, 'git status')
  await run($, 'something else')
  await run($, 'another thing')
  expect(sent).toEqual(['haiku', SONNET, SONNET])
})

test('a long chat is not downgraded', async ($, on) => {
  const { sent } = engine(on, ['simple'], 150000)
  await route($, 'on')
  await run($, 'git status')
  expect(sent).toEqual([SONNET])
})

test('hard work goes up however long the chat is', async ($, on) => {
  const { sent } = engine(on, ['hard'], 150000)
  await route($, 'on')
  await run($, 'design the new event pipeline')
  expect(sent).toEqual(['opus'])
})

test('a stronger model is never lowered for hard work', async ($, on) => {
  const { sent } = engine(on, ['hard'])
  await route($, 'on')
  await run($, 'design the new event pipeline', 'claude-fable-5-2')
  expect(sent).toEqual(['claude-fable-5-2'])
})

test('a subagent with no named model is routed, sonnet when unsure', async ($, on) => {
  engine(on, ['simple', null])
  await route($, 'on')
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'haiku' })
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'sonnet' })
})

test('a named subagent model is kept', async ($, on) => {
  const { asked } = engine(on, ['simple'])
  await route($, 'on')
  expect(await $.agent.spawn({ ...SPAWN, model: 'opus' } as never)).toMatchObject({ model: 'opus' })
  expect(asked.length).toBe(0)
})

test('the status line shows the model, the level and a blocked downgrade', async ($, on) => {
  const { lines } = engine(on, ['hard', 'simple'], 150000)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await route($, 'on')
  await run($, 'design the new event pipeline')
  await run($, 'git status')
  expect(lines).toEqual(['off', 'on', 'on · opus · hard', 'on · sonnet · simple · downgrade blocked (cache)'])
})

test('the status line says when the router is off', async ($, on) => {
  const { lines } = engine(on, [])
  await route($, 'off')
  expect(lines).toEqual(['off'])
})

const FOOTER = { plugin: 'model-router', component: 'PromptHint', props: { isDraft: false, isWorking: false, hint: '' } } as const

test('desktop puts a control under the prompt and opens no panel', async ($, on) => {
  const { lines, opened } = engine(on, ['simple'], 1000, true, 'claude-haiku-5-5')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await route($, 'on')
  await run($, 'git status')
  expect(opened).toEqual([])
  expect(lines.every(line => line === undefined)).toBe(true)
  const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Haiku/ })).toMatchObject({ text: 'Last used: Haiku · Simple' })
  await ui.unmount()
})

test('the toggle turns routing off and leaves the picked model alone', async ($, on) => {
  const { sent, asked } = engine(on, ['simple'], 1000, true)
  await route($, 'on')
  const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  await ui.press({ key: 'toggle' })
  await run($, 'git status', 'claude-fable-5-2')
  expect(sent).toEqual(['claude-fable-5-2'])
  expect(asked.length).toBe(0)
  expect(await ui.find({ type: 'Text', text: /Last used/ })).toBeUndefined()
  await ui.unmount()
})

test('the terminal footer is left to the engine', async ($, on) => {
  engine(on, [])
  const ui = await $.ui.mount({ ...FOOTER, surface: 'terminal' })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('turning off clears the last routing, and back on shows none of it', async ($, on) => {
  const { lines } = engine(on, ['hard'], 1000, true, 'claude-opus-5-5')
  await route($, 'on')
  const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  await run($, 'design the new event pipeline')
  expect(await ui.find({ type: 'Text', text: /Last used: Opus · Hard/ })).toBeDefined()
  await ui.press({ key: 'toggle' })
  await ui.press({ key: 'toggle' })
  expect(await ui.find({ type: 'Text', text: /Last used/ })).toBeUndefined()
  await ui.unmount()
  expect(lines.every(line => line === undefined)).toBe(true)
})

test('a new session is off: nothing is classified and the picked model runs', async ($, on) => {
  const { sent, asked, dialogs } = engine(on, ['simple'])
  await run($, 'git status', 'claude-fable-5-2')
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'inherited' })
  expect(sent).toEqual(['claude-fable-5-2'])
  expect(asked.length).toBe(0)
  expect(dialogs.length).toBe(0)
})

for (const [how, choice] of [['cancelling', 'Cancel'], ['dismissing', null], ['typing something else', 'yes please']] as const) {
  test(`${how} the confirmation leaves the router off`, async ($, on) => {
    const { sent, asked, dialogs } = engine(on, ['simple'], 1000, true, undefined, [choice, choice])
    expect(await route($, 'on')).toMatchObject({ text: expect.stringContaining('Model router is off') })
    const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
    await ui.press({ key: 'toggle' })
    await run($, 'git status')
    expect(dialogs.length).toBe(2)
    expect(sent).toEqual([SONNET])
    expect(asked.length).toBe(0)
    await ui.unmount()
  })
}

test('the toggle asks to enable, and turns off without asking', async ($, on) => {
  const { sent, dialogs } = engine(on, ['simple'], 1000, true)
  const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  await ui.press({ key: 'toggle' })
  expect(dialogs.length).toBe(1)
  expect(dialogs[0]).toMatch(/this session\?/)
  await run($, 'git status')
  await ui.press({ key: 'toggle' })
  await route($, 'off')
  await run($, 'git status')
  expect(dialogs.length).toBe(1)
  expect(sent).toEqual(['haiku', SONNET])
  await ui.unmount()
})

test('/clear starts the next session off', async ($, on) => {
  const { sent } = engine(on, ['hard'])
  await route($, 'on')
  await $.session.end({ reason: 'clear', sessionId: 's', resume: { id: 's' } } as never)
  await run($, 'git status')
  expect(sent).toEqual([SONNET])
})

test('a follow-up does not inherit a task from before the router was off', async ($, on) => {
  const { sent } = engine(on, ['hard', 'followup'])
  await route($, 'on')
  await run($, 'find why the two services disagree')
  await route($, 'off')
  await route($, 'on')
  await run($, 'fix it')
  expect(sent).toEqual(['opus', SONNET])
})

test('the classifier is told to prefer normal over hard', async ($, on) => {
  const { instructions } = engine(on, ['normal'])
  await route($, 'on')
  await run($, 'review this change')
  expect(instructions[0]).toContain('unsure between normal and hard, answer normal')
  expect(instructions[0]).toContain('is not that evidence')
})

test('hard work asks before going above the Sonnet baseline', async ($, on) => {
  const { sent, dialogs } = engine(on, ['hard'])
  await route($, 'on')
  await run($, 'design the new event pipeline')
  expect(dialogs.length).toBe(2)
  expect(dialogs[1]).toContain('Use opus')
  expect(sent).toEqual(['opus'])
})

for (const [how, choice] of [['declining', 'Stay on sonnet'], ['dismissing', null], ['typing something else', 'sure']] as const) {
  test(`${how} the escalation stays on the baseline, subagents and follow-ups too`, async ($, on) => {
    const { sent, dialogs } = engine(on, ['hard', 'hard', 'followup'], 1000, false, undefined, [SONNET_BASE, choice])
    await route($, 'on')
    await run($, 'design the new event pipeline')
    expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'sonnet' })
    await run($, 'continue')
    expect(sent).toEqual([SONNET, SONNET])
    expect(dialogs.length).toBe(2)
  })
}

test('each new hard task asks again', async ($, on) => {
  const { dialogs } = engine(on, ['hard', 'hard'])
  await route($, 'on')
  await run($, 'design the new event pipeline')
  await run($, 'now find the consistency bug')
  expect(dialogs.length).toBe(3)
})

test('a hard subagent of an easy task asks, and a declined one gets the baseline', async ($, on) => {
  const { dialogs } = engine(on, ['hard'], 1000, false, undefined, [SONNET_BASE, 'Stay on sonnet'])
  await route($, 'on')
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'sonnet' })
  expect(dialogs.length).toBe(2)
})

test('the Opus baseline runs hard work on opus without asking, and downgrades the rest', async ($, on) => {
  const { sent, dialogs } = engine(on, ['hard', 'normal', 'simple', 'hard'], 1000, false, undefined, [OPUS_BASE])
  await route($, 'on')
  for (const text of ['design it', 'add a retry', 'git status', 'find the race']) await run($, text, 'claude-opus-5-5')
  expect(sent).toEqual(['claude-opus-5-5', 'sonnet', 'haiku', 'claude-opus-5-5'])
  expect(dialogs.length).toBe(1)
})

test('returning to the Opus baseline after a downgrade does not ask', async ($, on) => {
  const { sent, dialogs } = engine(on, ['simple', 'hard'], 1000, false, undefined, [OPUS_BASE])
  await route($, 'on')
  await run($, 'git status')
  await run($, 'design it')
  expect(sent).toEqual(['haiku', 'opus'])
  expect(dialogs.length).toBe(1)
})

test('under the Opus baseline an unclassified task runs on opus', async ($, on) => {
  const { sent } = engine(on, [null, 'followup'], 1000, false, undefined, [OPUS_BASE])
  await route($, 'on')
  await run($, 'something')
  await run($, 'continue')
  expect(sent).toEqual(['opus', 'opus'])
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'opus' })
})

test('a session model above the baseline is brought down even in a long chat', async ($, on) => {
  const { sent } = engine(on, ['normal', 'simple'], 150000)
  await route($, 'on')
  await run($, 'add a retry', 'claude-opus-5-5')
  await run($, 'git status', 'claude-opus-5-5')
  expect(sent).toEqual(['sonnet', 'sonnet'])
})

test('a configured model above the baseline needs approval too', async ($, on) => {
  const { sent } = engine(on, ['hard'], 1000, false, undefined, [SONNET_BASE, null])
  await route($, 'on')
  await run($, 'design it', 'claude-haiku-5-5')
  expect(sent).toEqual(['sonnet'])
})
