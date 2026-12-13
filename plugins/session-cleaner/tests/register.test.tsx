import { expect, test } from 'claude-code/testing'

const NOW = Date.parse('2026-12-10T00:00:00Z')
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString()
const PANE = {
  plugin: 'session-cleaner',
  component: 'Pane',
  requestId: 'session-cleaner',
  surface: 'desktop',
  props: {
    title: 'Clean sessions',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const row = (sessionId: string, days: number, extra = {}) => ({
  sessionId,
  title: sessionId,
  cwd: '/repo',
  originCwd: '/repo',
  isRemote: false,
  isRunning: false,
  isArchived: false,
  state: 'idle',
  lastActivityAt: ago(days),
  ...extra,
})

/** Stands for the app: a session store behind the four tools. */
function app(on: any) {
  const sessions = [
    row('old', 40),
    row('week', 10),
    row('fresh', 2),
    row('pinned', 40, { pinned: true }),
    row('running', 40, { isRunning: true }),
    row('tree', 40, { branch: 'claude/x' }),
    row('hidden-tree', 40, { hidden: { worktreePath: '/elsewhere' } }),
    row('remote', 40, { hidden: { isRemote: true } }),
    row('parent', 40),
    row('child', 1, { startedBy: 'parent' }),
  ]
  const archived: string[] = []
  const prompts: string[] = []
  on('clock.now', () => ({ value: NOW }))
  on('command.register', () => ({ value: { command: 'clean-sessions' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('prompt.submit', (_: any, e: any) => {
    prompts.push(e.text)
    return { text: e.text }
  })
  on('tool.call', (_: any, e: any) => {
    const reply = (value: unknown) => ({ result: {}, text: JSON.stringify(value) })
    const name = e.tool.replace('mcp__ccd_session_mgmt__', '')
    if (name === 'list_sessions')
      return reply(
        sessions
          .filter(s => !archived.includes(s.sessionId))
          .map(({ hidden, originCwd, isRemote, ...s }: any) => s),
      )
    if (name === 'get_session') {
      const s: any = sessions.find(x => x.sessionId === e.session_id)
      return reply(s ? { ...s, ...s.hidden } : { sessionId: 'me' })
    }
    if (name === 'archive_session') archived.push(e.session_id)
    return reply({})
  })
  return { archived, prompts }
}

const shows = async (ui: any, text: RegExp) =>
  expect(await ui.find({ type: 'Text', text })).toBeTruthy()

test('previews, then archives only after confirmation', async ($, on) => {
  const { archived } = app(on)
  await $.command.run({ command: 'clean-sessions', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await shows(ui, /^2 matching/)
  await shows(ui, /1 pinned/)
  await shows(ui, /1 has side sessions/)
  await shows(ui, /2 worktree not verifiable/)
  await ui.press({ key: 'days-30' })
  await shows(ui, /^1 matching/)
  await ui.press({ key: 'days-7' })
  await ui.press({ key: 'act' })
  expect(archived.length).toBe(0)
  await ui.press({ key: 'confirm' })
  expect(archived.join()).toBe('old,week')
  await shows(ui, /Archived 2 of 2/)
  await ui.unmount()
})

test('delete goes through the model and is held to the list', async ($, on) => {
  const { archived, prompts } = app(on)
  await $.command.run({ command: 'clean-sessions', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'delete' })
  await ui.press({ key: 'act' })
  expect(prompts.length).toBe(0)
  await ui.press({ key: 'confirm' })
  expect(prompts[0]).toMatch(/\["old","week"\]/)
  expect(archived.length).toBe(0)

  const call = (args: object) =>
    $.tool.call({ tool: 'mcp__ccd_session_mgmt__delete_session', ...args } as any)
  expect((await call({ session_ids: ['old', 'tree'] })).deny).toBeTruthy()
  expect(
    (await call({ session_ids: ['old'], force_worktree_cleanup: true })).deny,
  ).toBeTruthy()
  expect((await call({ session_ids: ['old', 'week'] })).deny).toBeFalsy()
  await ui.unmount()
})

test('the footer button opens the same preview and changes nothing', async ($, on) => {
  const { archived, prompts } = app(on)
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine hint</Text>
  })
  const footer = await $.ui.mount({
    plugin: 'session-cleaner',
    component: 'PromptHint',
    requestId: 'hint',
    surface: 'desktop',
    props: { isDraft: false, isWorking: false, hint: '' },
  } as any)
  await shows(footer, /engine hint/)
  await footer.press({ key: 'clean-sessions' })
  const ui = await $.ui.mount(PANE)
  await shows(ui, /^2 matching/)
  expect(archived.length + prompts.length).toBe(0)
  await ui.unmount()
  await footer.unmount()
})
