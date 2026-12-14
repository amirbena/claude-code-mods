import { expect, test } from 'claude-code/testing'

const NOW = Date.parse('2026-12-10T00:00:00Z')
const REPO = '/repo'
const WT = `${REPO}/.claude/worktrees/`
const PANE = {
  plugin: 'worktree-cleaner',
  component: 'Pane',
  requestId: 'worktree-cleaner',
  surface: 'desktop',
  props: {
    title: 'Clean worktrees',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const SAVED = '/home/u/.claude/projects/-repo/s1/tool-results/toolu_1.txt'
// The runtime's notice for an oversized reply.
const notice = (path: string) =>
  `<persisted-output>\nOutput too large (50.2KB). Full output saved to: ${path}\n\n` +
  `Preview (first 2KB):\n[{"sessionId":"\n...\n</persisted-output>`
type Saved = { path?: string; body?: string; isLink?: boolean; inResult?: boolean }

/** Stands for the app and git: one repository with four worktrees. */
function host(on: any, { canList = true, saved = undefined as Saved | undefined } = {}) {
  const removals: string[][] = []
  const trees = ['done', 'dirty', 'used', 'locked']
  const session = {
    sessionId: 'busy',
    cwd: `${WT}used`,
    originCwd: REPO,
    isRunning: true,
    isArchived: false,
    state: 'running',
  }
  // Outside the repository: a session at its root protects all of its worktrees.
  const self = { sessionId: 'me', cwd: '/elsewhere', originCwd: '/elsewhere' }

  on('clock.now', () => ({ value: NOW }))
  on('command.register', () => ({ value: { command: 'clean-worktrees' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('tool.call', (_: any, e: any) => {
    const reply = (value: unknown) => ({ result: {}, text: JSON.stringify(value) })
    if (e.tool.endsWith('list_sessions')) {
      // As seen in Desktop: the structured result can hold the whole reply beside the notice.
      if (saved)
        return {
          result: saved.inResult ? JSON.stringify([session]) : {},
          text: notice(saved.path ?? SAVED),
        }
      return canList ? reply([session]) : { deny: 'unavailable' }
    }
    return reply(e.session_id === 'self' ? self : session)
  })
  on('fs.stat', (_: any, e: any) => ({
    value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false, realPath: e.path },
  }))
  on('session.id', () => ({ value: 's1' }))
  on('fs.read', () => ({ value: saved?.body ?? JSON.stringify([session]) }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = e.argv
    const cwd: string = e.init?.cwd ?? ''
    const line = argv.join(' ')
    const ok = (stdout = '') => ({ value: { exitCode: 0, stdout, stderr: '' } })
    if (line.startsWith('git worktree remove')) {
      removals.push(argv)
      return ok()
    }
    if (line.startsWith('git worktree list'))
      return ok(
        [
          `worktree ${REPO}\nHEAD abc\nbranch refs/heads/main`,
          ...trees.map(
            t =>
              `worktree ${WT}${t}\nHEAD abc\nbranch refs/heads/${t}` +
              (t === 'locked' ? '\nlocked' : ''),
          ),
        ].join('\n\n'),
      )
    if (line.endsWith('--show-toplevel')) return ok(cwd)
    if (line.endsWith('--git-common-dir')) return ok(`${REPO}/.git`)
    if (line.startsWith('git status')) return ok(cwd === `${WT}dirty` ? '?? notes.txt' : '')
    return ok('abc')
  })

  return { removals }
}

const shows = async (ui: any, text: RegExp) =>
  expect(await ui.find({ type: 'Text', text })).toBeTruthy()

test('previews, then removes only the safe worktree after confirmation, without force', async ($, on) => {
  const { removals } = host(on)
  await $.command.run({ command: 'clean-worktrees', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await shows(ui, /^1 removable/)
  await shows(ui, /^3 protected/)
  await ui.press({ key: 'act' })
  expect(removals.length).toBe(0)
  await ui.press({ key: 'confirm' })
  expect(removals).toEqual([['git', 'worktree', 'remove', `${WT}done`]])
  await ui.unmount()
})

test('a failed scan removes nothing and offers no removal', async ($, on) => {
  const { removals } = host(on, { canList: false })
  await $.command.run({ command: 'clean-worktrees', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await shows(ui, /Scan failed/)
  expect(await ui.find({ key: 'act' })).toBeUndefined()
  expect(removals.length).toBe(0)
  await ui.unmount()
})

test('an oversized list still protects the worktrees its sessions use', async ($, on) => {
  const { removals } = host(on, { saved: {} })
  await $.command.run({ command: 'clean-worktrees', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await shows(ui, /^1 removable/)
  await shows(ui, /^3 protected/)
  await ui.press({ key: 'act' })
  await ui.press({ key: 'confirm' })
  expect(removals).toEqual([['git', 'worktree', 'remove', `${WT}done`]])
  await ui.unmount()
})

test('saved content blocks are unwrapped', async ($, on) => {
  const blocks = JSON.stringify([{ type: 'text', text: '[]' }])
  host(on, { saved: { body: blocks } })
  await $.command.run({ command: 'clean-worktrees', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await shows(ui, /removable/)
  await ui.unmount()
})

for (const [name, saved] of [
  ['a path outside the tool results', { path: '/home/u/.ssh/id_rsa' }],
  ['a parent-directory path', { path: SAVED.replace('/-repo/', '/../') }],
  ['a cut-off copy', { body: '[{"sessionId":' }],
  ['a reply that is not a session list', { body: '{"sessions":[]}' }],
] as const)
  test(`removes nothing on ${name}`, async ($, on) => {
    const { removals } = host(on, { saved })
    await $.command.run({ command: 'clean-worktrees', args: '' } as any)
    const ui = await $.ui.mount(PANE)
    await shows(ui, /Scan failed/)
    expect(await ui.find({ key: 'act' })).toBeUndefined()
    expect(await ui.find({ key: 'retry' })).toBeTruthy()
    expect(removals.length).toBe(0)
    await ui.unmount()
  })

test('recovers an oversized list from the structured result', async ($, on) => {
  host(on, { saved: { inResult: true, path: '/not/read' } })
  await $.command.run({ command: 'clean-worktrees', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await shows(ui, /^1 removable/)
  await ui.unmount()
})
