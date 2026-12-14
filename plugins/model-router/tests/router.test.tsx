import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

const HAIKU = 'claude-haiku-5-5'
const SONNET = 'claude-sonnet-5-5'
const OPUS = 'claude-opus-5-5'
const FABLE = 'claude-fable-5-2'
const SPAWN = { tool_use_id: 'u', prompt: 'list the files', description: 'list', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5' }

// What the environment offers: the session's model, whether `/model` lists
// Fable and whether a call to it is answered, and the organization's allowlist.
type World = { current?: string; isListed?: boolean; isAnswering?: boolean; allow?: readonly string[] }

// Stands for the engine. The classifier gives `answers` in order; `null` fails.
// `choices` answers the dialogs in order; `null` dismisses one. Past its end,
// each dialog gets its first option: Enable, Stay on the current model, Approve.
function engine(on: On, answers: (string | null)[], tokens = 1000, desktop = false, answeredBy?: string, choices: (string | null)[] = [], world: World = {}) {
  const dialogs: string[] = []
  const offered: string[][] = []
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const { question, options } = e.questions[0]!
    const labels = options.map(option => option.label)
    dialogs.push(question)
    offered.push(labels)
    const choice = choices.length === 0 ? labels[0] : choices.shift()

    return choice == null ? { deny: 'dismissed' } : ({ result: { questions: e.questions, answers: { [question]: choice } } } as never)
  })
  on('session.model', () => ({ value: world.current ?? SONNET }))
  on('settings.read', () => ({ value: world.allow === undefined ? {} : { availableModels: world.allow } }) as never)
  on('config.list', () => ({ value: [{ key: 'model', options: world.isListed ? ['haiku', 'sonnet', 'opus', 'fable'] : ['haiku', 'sonnet', 'opus'] }] }) as never)
  const probes: string[] = []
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
    if (e.prompt === 'Reply with: ok') {
      probes.push(e.model)

      return { value: (world.isAnswering === false ? { isAnswered: false, reason: 'api-error' } : { isAnswered: true, text: 'ok' }) as never }
    }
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

  return { sent, asked, instructions, lines, opened, dialogs, offered, probes }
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

test('a stronger model is never lowered for hard work once approved', async ($, on) => {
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

test('the status line shows each model transition', async ($, on) => {
  const { lines } = engine(on, ['simple', 'hard', 'normal', 'normal'])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await route($, 'on')
  for (const text of ['git status', 'design the new event pipeline', 'add a retry', 'add a test']) await run($, text)
  expect(lines).toEqual(['off', 'on', 'on · Sonnet → Haiku ↓', 'on · Haiku → Opus ↑', 'on · Opus → Sonnet ↓', 'on · Sonnet'])
})

test('a declined or blocked transition is not shown', async ($, on) => {
  // Stay on Sonnet at both dialogs, then a downgrade the cache protection blocks.
  const { lines } = engine(on, ['hard', 'simple'], 150000, false, undefined, ['Enable', 'Stay on Sonnet', 'Stay on Sonnet'])
  await route($, 'on')
  await run($, 'design the new event pipeline')
  await run($, 'git status')
  expect(lines).toEqual(['on', 'on · Sonnet', 'on · Sonnet'])
})

test('the transition shown is to the model that answered', async ($, on) => {
  const { lines } = engine(on, ['simple'], 1000, false, OPUS)
  await route($, 'on')
  await run($, 'git status')
  expect(lines).toEqual(['on', 'on · Sonnet → Haiku ↓', 'on · Sonnet → Opus ↑'])
})

test('/route status keeps the details, on and off are only confirmed', async ($, on) => {
  engine(on, ['hard', 'simple'], 150000)
  expect(await route($, 'on')).toMatchObject({ text: 'Model router is on.' })
  await run($, 'design the new event pipeline')
  await run($, 'git status')
  const text = 'Model router is on, approved up to opus (started at sonnet). Last used: sonnet. Task: simple. Downgrade blocked (cache). simple: haiku, normal: sonnet, hard: opus. Main chat downgrades below 60000 context tokens.'
  expect(await route($, 'status')).toMatchObject({ text })
  expect(await route($, '')).toMatchObject({ text })
  expect(await route($, 'off')).toMatchObject({ text: 'Model router is off.' })
  expect(await route($, 'status')).toMatchObject({ text: expect.stringContaining('Model router is off. simple: haiku') })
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
  expect(await ui.find({ type: 'Text', text: /Haiku/ })).toMatchObject({ text: 'Sonnet → Haiku ↓' })
  expect(await ui.find({ type: 'Text', text: /Approved|Simple/ })).toBeUndefined()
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
  expect(await ui.find({ type: 'Text', text: /Haiku|Sonnet|Opus|Fable/ })).toBeUndefined()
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
  expect(await ui.find({ type: 'Text', text: /Opus/ })).toBeDefined()
  await ui.press({ key: 'toggle' })
  await ui.press({ key: 'toggle' })
  expect(await ui.find({ type: 'Text', text: /Opus/ })).toBeUndefined()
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
  for (const [which, before] of [['first', []], ['second', ['Enable']]] as const) {
    test(`${how} the ${which} dialog leaves the router off`, async ($, on) => {
      const { sent, asked, dialogs } = engine(on, ['simple'], 1000, true, undefined, [...before, choice, ...before, choice])
      expect(await route($, 'on')).toMatchObject({ text: expect.stringContaining('Model router is off') })
      const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
      await ui.press({ key: 'toggle' })
      await run($, 'git status')
      expect(dialogs.length).toBe(2 * (before.length + 1))
      expect(sent).toEqual([SONNET])
      expect(asked.length).toBe(0)
      await ui.unmount()
    })
  }
}

test('the toggle asks to enable, and turns off without asking', async ($, on) => {
  const { sent, dialogs } = engine(on, ['simple'], 1000, true)
  const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  await ui.press({ key: 'toggle' })
  expect(dialogs.length).toBe(2)
  expect(dialogs[0]).toContain('Enable Model Router?')
  expect(dialogs[0]).toContain('Upgrades beyond your approved baseline require confirmation.')
  await run($, 'git status')
  await ui.press({ key: 'toggle' })
  await route($, 'off')
  await run($, 'git status')
  expect(dialogs.length).toBe(2)
  expect(sent).toEqual(['haiku', SONNET])
  await ui.unmount()
})

// What the second dialog offers for each session model.
const OFFERS = [
  [HAIKU, false, ['Stay on Haiku', 'Upgrade to Sonnet', 'Cancel']],
  [SONNET, true, ['Stay on Sonnet', 'Upgrade to Opus', 'Cancel']],
  [OPUS, true, ['Stay on Opus', 'Upgrade to Fable', 'Cancel']],
] as const

for (const [current, isListed, labels] of OFFERS) {
  test(`on ${current} the second dialog offers ${labels.join(', ')}`, async ($, on) => {
    const { offered } = engine(on, [], 1000, false, undefined, [], { current, isListed })
    await route($, 'on')
    expect(offered[1]).toEqual([...labels])
  })
}

for (const [how, world] of [['not listed', { current: OPUS }], ['listed but refused', { current: OPUS, isListed: true, isAnswering: false }], ['not allowed', { current: OPUS, isListed: true, allow: ['haiku', 'sonnet', 'opus'] }]] as const) {
  test(`on Opus with Fable ${how}, Opus is the baseline with no second dialog`, async ($, on) => {
    const { dialogs } = engine(on, [], 1000, false, undefined, [], world)
    await route($, 'on')
  expect(await route($, 'status')).toMatchObject({ text: expect.stringContaining('approved up to opus') })
    expect(dialogs.length).toBe(1)
  })
}

test('on Fable the router enables directly, without probing it', async ($, on) => {
  const { dialogs, probes } = engine(on, [], 1000, false, undefined, [], { current: FABLE })
  await route($, 'on')
  expect(await route($, 'status')).toMatchObject({ text: expect.stringContaining('approved up to fable') })
  expect(dialogs.length).toBe(1)
  expect(probes.length).toBe(0)
})

test('an unidentified model is picked explicitly, never guessed', async ($, on) => {
  const { offered, dialogs } = engine(on, [], 1000, false, undefined, ['Enable', 'Opus'], { current: 'some-model' })
  await route($, 'on')
  expect(await route($, 'status')).toMatchObject({ text: expect.stringContaining('approved up to opus') })
  expect(dialogs[1]).toContain('could not be identified')
  expect(offered[1]).toEqual(['Haiku', 'Sonnet', 'Opus', 'Cancel'])
})

test('with Fable usable, the explicit pick lists all four', async ($, on) => {
  const { offered } = engine(on, [], 1000, false, undefined, [], { current: '', isListed: true })
  await route($, 'on')
  expect(offered[1]).toEqual(['Haiku', 'Sonnet', 'Opus', 'Fable'])
})

// Every boundary: a session on `current`, a task of `level`, the model it wants.
const UP = [
  [HAIKU, 'normal', 'sonnet'],
  [HAIKU, 'hard', 'opus'],
  [HAIKU, 'exceptional', 'fable'],
  [SONNET, 'hard', 'opus'],
  [SONNET, 'exceptional', 'fable'],
  [OPUS, 'exceptional', 'fable'],
] as const

for (const [current, level, wanted] of UP) {
  test(`${current} to ${wanted} needs approval`, async ($, on) => {
    const own = current.split('-')[1]!
    const Own = own[0]!.toUpperCase() + own.slice(1)
    // Enable, stay, then decline the escalation.
    const choices = ['Enable', `Stay on ${Own}`, `Stay on ${Own}`]
    const { sent, dialogs } = engine(on, [level], 1000, false, undefined, choices, { current, isListed: true })
    await route($, 'on')
    await run($, 'design the thing', current)
    expect(dialogs.length).toBe(3)
    expect(dialogs[2]).toContain(`Use ${wanted[0]!.toUpperCase()}${wanted.slice(1)}?`)
    expect(dialogs[2]).toContain('design the thing')
    expect(sent).toEqual([current])
  })
}

test('automatic downgrades and the way back to the baseline never ask', async ($, on) => {
  const { sent, dialogs } = engine(on, ['simple', 'normal', 'hard'], 1000, false, undefined, [], { current: OPUS })
  await route($, 'on')
  for (const text of ['git status', 'add a retry', 'find the race']) await run($, text, OPUS)
  expect(sent).toEqual(['haiku', 'sonnet', OPUS])
  expect(dialogs.length).toBe(1)
})

test('Sonnet: one approval lasts the session, Fable needs another, a new session inherits none', async ($, on) => {
  const answers = ['hard', 'simple', 'normal', 'hard', 'followup', 'hard', 'exceptional', 'simple', 'exceptional', 'hard']
  const { sent, dialogs } = engine(on, answers, 1000, false, undefined, [], { isListed: true })
  await route($, 'on')
  for (const text of ['a', 'b', 'c', 'd', 'continue', 'e']) await run($, text)
  expect(sent).toEqual(['opus', 'haiku', SONNET, 'opus', 'opus', 'opus'])
  expect(dialogs.length).toBe(3)
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'fable' })
  expect(dialogs.length).toBe(4)
  expect(dialogs[3]).toContain('Use Fable?')
  await run($, 'git status')
  await run($, 'the open problem')
  expect(sent.slice(6)).toEqual(['haiku', 'fable'])
  expect(dialogs.length).toBe(4)

  await $.session.end({ reason: 'clear', sessionId: 's', resume: { id: 's' } } as never)
  answers.push('hard')
  await route($, 'on')
  expect(await route($, '')).toMatchObject({ text: expect.stringContaining('approved up to sonnet') })
  await run($, 'design it')
  // Two to enable again, then the escalation again.
  expect(dialogs.length).toBe(7)
  expect(dialogs[6]).toContain('Use Opus?')
})

test('Haiku: each approval raises the ceiling and stays', async ($, on) => {
  const answers = ['normal', 'simple', 'normal', 'hard', 'simple', 'normal', 'hard', 'exceptional']
  const { sent, dialogs } = engine(on, answers, 1000, false, undefined, [], { current: HAIKU, isListed: true })
  await route($, 'on')
  for (const text of ['a', 'b', 'c']) await run($, text, HAIKU)
  expect(sent).toEqual(['sonnet', HAIKU, 'sonnet'])
  expect(dialogs.length).toBe(3)
  for (const text of ['d', 'e', 'f', 'g']) await run($, text, HAIKU)
  expect(sent.slice(3)).toEqual(['opus', HAIKU, 'sonnet', 'opus'])
  expect(dialogs.length).toBe(4)
  await run($, 'h', HAIKU)
  expect(dialogs.length).toBe(5)
  expect(dialogs[4]).toContain('Use Fable?')
})

test('Opus: nothing up to Opus asks, Fable does once, and lower work keeps it approved', async ($, on) => {
  const answers = ['hard', 'simple', 'normal', 'hard', 'exceptional', 'simple', 'exceptional']
  const { sent, dialogs } = engine(on, answers, 1000, false, undefined, [], { current: OPUS, isListed: true })
  await route($, 'on')
  for (const text of ['a', 'b', 'c', 'd']) await run($, text, OPUS)
  expect(dialogs.length).toBe(2)
  for (const text of ['e', 'f', 'g']) await run($, text, OPUS)
  expect(sent).toEqual([OPUS, 'haiku', 'sonnet', OPUS, 'fable', 'haiku', 'fable'])
  expect(dialogs.length).toBe(3)
})

for (const [how, choice] of [['declining', 'Stay on Sonnet'], ['dismissing', null], ['typing something else', 'sure']] as const) {
  test(`${how} keeps the ceiling and is not asked again for that task`, async ($, on) => {
    const { sent, dialogs } = engine(on, ['hard', 'hard', 'followup', 'hard'], 1000, false, undefined, ['Enable', 'Stay on Sonnet', choice])
    await route($, 'on')
    await run($, 'design the new event pipeline')
    expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'sonnet' })
    await run($, 'continue')
    expect(sent).toEqual([SONNET, SONNET])
    expect(dialogs.length).toBe(3)
    expect(await route($, '')).toMatchObject({ text: expect.stringContaining('approved up to sonnet') })
  })
}

test('a new task after a decline may ask again', async ($, on) => {
  const { sent, dialogs } = engine(on, ['hard', 'hard'], 1000, false, undefined, ['Enable', 'Stay on Sonnet', 'Stay on Sonnet'])
  await route($, 'on')
  await run($, 'design the new event pipeline')
  await run($, 'now find the consistency bug')
  expect(dialogs.length).toBe(4)
  expect(sent).toEqual([SONNET, 'opus'])
})

test('parallel subagents share one escalation dialog', async ($, on) => {
  const { dialogs } = engine(on, ['hard', 'hard'])
  await route($, 'on')
  const [one, two] = await Promise.all([$.agent.spawn(SPAWN as never), $.agent.spawn(SPAWN as never)])
  expect([one.model, two.model]).toEqual(['opus', 'opus'])
  expect(dialogs.length).toBe(3)
})

test('turning the router off while the escalation dialog is up leaves the picked model', async ($, on) => {
  let open = () => {}
  let answer = () => {}
  const isOpen = new Promise<void>(resolve => (open = resolve))
  const wait = new Promise<void>(resolve => (answer = resolve))
  on('tool.call', { tool: 'AskUserQuestion' }, async (_, e, next) => {
    if (e.questions[0]!.question.startsWith('Use ')) {
      open()
      await wait
    }

    return next(e)
  })
  const { sent } = engine(on, ['hard'])
  await route($, 'on')
  const stream = run($, 'design it', HAIKU)
  await isOpen
  await route($, 'off')
  answer()
  await stream
  expect(sent).toEqual([HAIKU])
})

test('where Fable is unusable, exceptional work is treated as hard', async ($, on) => {
  const { sent, instructions, dialogs } = engine(on, ['exceptional'], 1000, false, undefined, [], { current: OPUS })
  await route($, 'on')
  await run($, 'the open problem', OPUS)
  expect(instructions[0]).not.toContain('exceptional')
  expect(sent).toEqual([OPUS])
  expect(dialogs.length).toBe(1)
})

test('a family the organization does not allow gives way to the one below', async ($, on) => {
  const { sent } = engine(on, ['hard'], 1000, false, undefined, [], { allow: ['haiku', 'sonnet'] })
  await route($, 'on')
  await run($, 'design it')
  expect(sent).toEqual([SONNET])
})

test('under an Opus baseline an unclassified task runs on opus', async ($, on) => {
  const { sent } = engine(on, [null, 'followup'], 1000, false, undefined, [], { current: OPUS })
  await route($, 'on')
  await run($, 'something', OPUS)
  await run($, 'continue', OPUS)
  expect(sent).toEqual([OPUS, OPUS])
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'opus' })
})

test('after an escalation an unclassified task still runs on the starting model', async ($, on) => {
  const { sent } = engine(on, ['hard', null])
  await route($, 'on')
  await run($, 'design it')
  await run($, 'something')
  expect(sent).toEqual(['opus', 'opus'])
  expect(await $.agent.spawn(SPAWN as never)).toMatchObject({ model: 'sonnet' })
})

test('a session model above the ceiling is brought down even in a long chat', async ($, on) => {
  const { sent } = engine(on, ['normal', 'simple'], 150000)
  await route($, 'on')
  await run($, 'add a retry', OPUS)
  await run($, 'git status', OPUS)
  expect(sent).toEqual(['sonnet', 'sonnet'])
})

test('a configured model above the ceiling needs approval too', async ($, on) => {
  const { sent } = engine(on, ['hard'], 1000, false, undefined, ['Enable', 'Stay on Sonnet', null])
  await route($, 'on')
  await run($, 'design it', HAIKU)
  expect(sent).toEqual(['sonnet'])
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
  expect(instructions[0]).toContain('are not evidence of harder work')
})
