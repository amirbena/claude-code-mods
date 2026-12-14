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

const SAVED = '/home/u/.claude/projects/-repo/s1/tool-results/toolu_1.txt'
// The runtime's notice for an oversized reply.
const notice = (path: string) =>
  `<persisted-output>\nOutput too large (50.2KB). Full output saved to: ${path}\n\n` +
  `Preview (first 2KB):\n[{"sessionId":"\n...\n</persisted-output>`
type Saved = { path?: string; body?: string; isLink?: boolean; inResult?: boolean; text?: string }

/** Stands for the app: a session store behind the four tools. */
function app(on: any, saved?: Saved) {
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
  on('session.id', () => ({ value: 's1' }))
  on('fs.stat', (_: any, e: any) => ({
    value: { kind: 'file', size: 100, mtimeMs: 0, isLink: saved?.isLink ?? false, realPath: e.path },
  }))
  let full = ''
  on('fs.read', () => ({ value: saved?.body ?? full }))
  on('command.register', () => ({ value: { command: 'clean-sessions' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('prompt.submit', (_: any, e: any) => {
    prompts.push(e.text)
    return { text: e.text }
  })
  on('tool.call', (_: any, e: any) => {
    const reply = (value: unknown) => ({ result: {}, text: JSON.stringify(value) })
    const name = e.tool.replace('mcp__ccd_session_mgmt__', '')
    if (name === 'list_sessions') {
      const listed = sessions
        .filter(s => !archived.includes(s.sessionId))
        .map(({ hidden, originCwd, isRemote, ...s }: any) => s)
      if (!saved) return reply(listed)
      full = JSON.stringify(listed, null, 2)
      // As seen in Desktop: the structured result can hold the whole reply beside the notice.
      return {
        result: saved.inResult ? full : {},
        text: saved.text ?? notice(saved.path ?? SAVED),
      }
    }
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

test('an oversized list is read in full from the saved copy', async ($, on) => {
  const { archived } = app(on, {})
  await $.command.run({ command: 'clean-sessions', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await shows(ui, /^2 matching/)
  await ui.press({ key: 'act' })
  await ui.press({ key: 'confirm' })
  expect(archived.join()).toBe('old,week')
  await ui.unmount()
})

const FULL_PAGE = JSON.stringify(Array.from({ length: 500 }, (_, i) => row(`s${i}`, 40)))
for (const [name, saved, why] of [
  ['a path outside the tool results', { path: '/etc/passwd' }, /tool-results folder/],
  ['another session’s results', { path: SAVED.replace('/s1/', '/s2/') }, /tool-results folder/],
  ['a link', { isLink: true }, /not a regular file/],
  ['a cut-off copy', { body: '[{"sessionId":"old"' }, /incomplete or invalid/],
  ['a full page', { body: FULL_PAGE }, /may be incomplete/],
] as const)
  test(`offers nothing on ${name}`, async ($, on) => {
    const { archived, prompts } = app(on, saved)
    await $.command.run({ command: 'clean-sessions', args: '' } as any)
    const ui = await $.ui.mount(PANE)
    await shows(ui, why)
    await shows(ui, /^0 matching/)
    expect(await ui.find({ key: 'act' })).toBeUndefined()
    expect(await ui.find({ key: 'rescan' })).toBeTruthy()
    expect(archived.length + prompts.length).toBe(0)
    await ui.unmount()
  })

test('a failed recheck at confirmation archives nothing and keeps the pane usable', async ($, on) => {
  const saved: Saved = {}
  const { archived } = app(on, saved)
  await $.command.run({ command: 'clean-sessions', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'act' })
  saved.body = 'not json'
  await ui.press({ key: 'confirm' })
  await shows(ui, /Nothing was changed/)
  expect(await ui.find({ key: 'act' })).toBeUndefined()
  expect(archived.length).toBe(0)
  await ui.unmount()
})

for (const mode of ['archive', 'delete'] as const)
  test(`a list that fills up before confirmation stops ${mode}`, async ($, on) => {
    const saved: Saved = {}
    const { archived, prompts } = app(on, saved)
    await $.command.run({ command: 'clean-sessions', args: '' } as any)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: mode })
    await ui.press({ key: 'act' })
    saved.body = FULL_PAGE
    await ui.press({ key: 'confirm' })
    await shows(ui, /Nothing was changed.*may be incomplete/)
    expect(await ui.find({ key: 'act' })).toBeUndefined()
    expect(archived.length + prompts.length).toBe(0)
    await ui.unmount()
  })

test('does not report archived sessions it cannot verify', async ($, on) => {
  let archived: string[] = []
  const saved: Saved = {
    get body() {
      return archived.length ? FULL_PAGE : undefined
    },
  }
  ;({ archived } = app(on, saved))
  await $.command.run({ command: 'clean-sessions', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'act' })
  await ui.press({ key: 'confirm' })
  await shows(ui, /Asked to archive 2, but the result could not be checked/)
  expect(await ui.find({ type: 'Text', text: /Archived \d/ })).toBeUndefined()
  await ui.unmount()
})

for (const [name, saved] of [
  ['from the structured result', { inResult: true, path: '/not/read' }],
  [
    'named by the token-limit notice',
    {
      text:
        `Error: result (110,211 characters across 2,342 lines) exceeds maximum allowed tokens. ` +
        `Output has been saved to ${SAVED}.\nFormat: Plain text`,
    },
  ],
] as const)
  test(`recovers an oversized list ${name}`, async ($, on) => {
    app(on, saved)
    await $.command.run({ command: 'clean-sessions', args: '' } as any)
    const ui = await $.ui.mount(PANE)
    await shows(ui, /^2 matching/)
    await ui.unmount()
  })
