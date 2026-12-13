import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Entry, View } from '../types'

const PANE = 'worktree-cleaner'
const API = 'mcp__ccd_session_mgmt__'
const MARK = '/.claude/worktrees/'
const DAY = 86_400_000
const LIMIT = 500
const RECENT_DAYS = 7 // a session this recently active still protects its worktree
const RESTING = ['idle', 'unread', 'failed']

type Session = {
  sessionId: string
  title?: string
  cwd?: string
  originCwd?: string
  worktreePath?: string
  isRemote?: boolean
  isRunning?: boolean
  isArchived?: boolean
  pinned?: boolean
  state?: string
  nestedUnder?: string
  startedBy?: string
  lastActivityAt?: string
}

type Worktree = { path: string; branch?: string; head?: string; isLocked: boolean; isPrunable: boolean }

const view = atom(
  { plugin: 'worktree-cleaner', key: 'view' } as const,
  { phase: 'preview', isFailed: false, removable: [], protectedRows: [], note: '' } as View,
)

async function api($: EngineInterface, name: string, args: Record<string, unknown>) {
  const ran: any = await $.tool.call({ tool: API + name, ...args } as any)
  const text: string =
    ran.deny ??
    ran.text ??
    (typeof ran.result === 'string'
      ? ran.result
      : (ran.result ?? []).map((b: any) => b.text ?? '').join(''))
  if (ran.deny || ran.isError) throw new Error(`${name}: ${text.slice(0, 160)}`)
  return text
}

// The tool answers JSON, but an oversized answer comes back as a "<persisted-output>" notice.
// Look at the reply before parsing it, and say what it was when it is not JSON.
async function json<T>($: EngineInterface, name: string, args: Record<string, unknown>): Promise<T> {
  const text = (await api($, name, args)).trim()
  if (!text.startsWith('[') && !text.startsWith('{'))
    throw new Error(`${name} did not return JSON: ${text.slice(0, 120).replace(/\s+/g, ' ')}`)
  return JSON.parse(text) as T
}

type Git = { ok: boolean; out: string }
// No shell, a fixed argv; a failure to run is a failed check, never a pass.
async function git($: EngineInterface, cwd: string, args: string[]): Promise<Git> {
  try {
    const r = await $.process.run(['git', ...args], { cwd, timeoutMs: 60_000 })
    return { ok: r.exitCode === 0, out: r.stdout.trim() }
  } catch {
    return { ok: false, out: '' }
  }
}

function parseWorktrees(text: string): Worktree[] {
  const rows: Worktree[] = []
  for (const block of text.split(/\n\s*\n/)) {
    const row: Worktree = { path: '', isLocked: false, isPrunable: false }
    for (const line of block.split('\n')) {
      if (line.startsWith('worktree ')) row.path = line.slice(9)
      else if (line.startsWith('HEAD ')) row.head = line.slice(5)
      else if (line.startsWith('branch ')) row.branch = line.slice(7).replace('refs/heads/', '')
      else if (line === 'locked' || line.startsWith('locked ')) row.isLocked = true
      else if (line === 'prunable' || line.startsWith('prunable ')) row.isPrunable = true
    }
    if (row.path) rows.push(row)
  }
  return rows
}

const inside = (path: string, dir: string) => path === dir || path.startsWith(dir.replace(/\/$/, '') + '/')

const isResting = (s: Session) => s.isRunning === false && RESTING.includes(s.state ?? '')

async function sessions($: EngineInterface): Promise<{ rows: Session[]; self: Session }> {
  // Archived sessions never protect a worktree, and listing them makes the answer too large.
  const rows = await json<Session[]>($, 'list_sessions', { limit: LIMIT })
  // A full page may be cut off, which would hide sessions that use a worktree.
  if (rows.length >= LIMIT) throw new Error(`more than ${LIMIT - 1} sessions; cannot be sure none uses a worktree`)
  const self = await json<Session>($, 'get_session', { session_id: 'self' })
  // The list leaves out some fields (isRemote, originCwd), so a session that
  // touches a worktree is read in full before it counts.
  return { rows, self }
}

const full = ($: EngineInterface, id: string) =>
  json<Session>($, 'get_session', { session_id: id }).catch(() => null)

/** Why a session protects the worktree at `path`, or null when it does not. */
function protects(s: Session, now: number): string | null {
  if (s.isArchived) return null
  if (s.pinned) return 'pinned session'
  if (s.isRunning !== false || !isResting(s)) return 'active or running session'
  if (s.isRemote) return 'remote session'
  const t = Date.parse(s.lastActivityAt ?? '')
  // An unreadable date counts as recent.
  if (!(t < now - RECENT_DAYS * DAY)) return `session active within ${RECENT_DAYS} days`
  return null
}

async function inspect(
  $: EngineInterface,
  repo: string,
  wt: Worktree,
  linked: Session[],
  self: Session,
  roots: Set<string>,
  now: number,
): Promise<string | null> {
  if (wt.isLocked) return 'locked'
  if (wt.isPrunable) return 'missing on disk (prune manually)'
  if (roots.has(wt.path)) return 'main working directory'
  if (self.cwd && (inside(self.cwd, wt.path) || inside(wt.path, self.cwd))) return 'current session'
  for (const s of linked) {
    const why = protects(s, now)
    if (why) return why
  }
  // Ownership: a linked checkout of the repo, and git agrees on where it is.
  const top = await git($, wt.path, ['rev-parse', '--show-toplevel'])
  const common = await git($, wt.path, ['rev-parse', '--git-common-dir'])
  const gitFile = await $.fs.stat(`${wt.path}/.git`).catch(() => null)
  if (!top.ok || top.out !== wt.path || !common.ok || !gitFile || gitFile.kind !== 'file')
    return 'ownership not verifiable'
  const main = await git($, wt.path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  if (!main.ok || !(main.out === `${repo}/.git` || main.out.startsWith(repo + '/')))
    return 'ownership not verifiable'

  const status = await git($, wt.path, ['status', '--porcelain=v1', '--untracked-files=all'])
  if (!status.ok) return 'status not readable'
  if (status.out !== '') return 'uncommitted or untracked changes'

  const head = await git($, wt.path, ['rev-parse', '--verify', 'HEAD'])
  if (!head.ok) return 'HEAD not readable'
  const base = await baseRef($, repo)
  if (!base) return 'no base branch to compare with'
  const merged = await ancestor($, wt.path, head.out, base)
  if (merged === 0) return null
  if (merged !== 1) return 'merge state not verifiable'

  // Not an ancestor: a squash merge leaves no ancestry, so ask GitHub.
  return squashed($, repo, wt.branch, head.out, base)
}

// git merge-base --is-ancestor: 0 yes, 1 no, anything else (or a failure to run) inconclusive.
async function ancestor($: EngineInterface, cwd: string, commit: string, of: string): Promise<number> {
  const r = await $.process.run(['git', 'merge-base', '--is-ancestor', commit, of], { cwd }).catch(() => null)
  return r === null ? -1 : r.exitCode
}

type Pr = { number: number; headRefOid: string; baseRefName: string; isCrossRepository: boolean; mergeCommit?: { oid: string } | null }

/**
 * null when a merged PR from this branch had exactly this HEAD as its last commit
 * and its merge commit is on the base branch; otherwise the reason it stays protected.
 */
async function squashed($: EngineInterface, repo: string, branch: string | undefined, head: string, base: string) {
  if (!branch) return `commits not merged into ${base}`
  const r = await $.process
    .run(
      ['gh', 'pr', 'list', '--head', branch, '--state', 'merged', '--limit', '30',
        '--json', 'number,headRefOid,baseRefName,isCrossRepository,mergeCommit'],
      { cwd: repo, timeoutMs: 30_000 },
    )
    .catch(() => null)
  if (r === null || r.exitCode !== 0) return `commits not merged into ${base}; PR lookup failed`
  let prs: Pr[]
  try {
    prs = JSON.parse(r.stdout)
  } catch {
    return `commits not merged into ${base}; PR lookup unreadable`
  }
  const baseName = base.replace(/^origin\//, '')
  const same = prs.filter(p => !p.isCrossRepository && p.baseRefName === baseName)
  const match = same.find(p => p.headRefOid === head && p.mergeCommit?.oid)
  if (!match) {
    return same.length
      ? `commits beyond merged PR #${same[0]!.number}`
      : `commits not merged into ${base}`
  }
  // The merge commit must be on the local base ref, or the merge is not confirmed.
  const onBase = await ancestor($, repo, match.mergeCommit!.oid, base)
  if (onBase !== 0) return `PR #${match.number} merged, but ${base} lacks it locally (fetch first)`
  return null
}

async function baseRef($: EngineInterface, repo: string): Promise<string | null> {
  const head = await git($, repo, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
  const tries = [head.ok ? head.out : '', 'origin/main', 'origin/master', 'main', 'master'].filter(Boolean)
  for (const ref of tries) if ((await git($, repo, ['rev-parse', '--verify', '--quiet', ref])).ok) return ref
  return null
}

async function find($: EngineInterface) {
  // If this host cannot run commands, say so instead of calling every worktree unverifiable.
  await $.process.run(['git', '--version']).catch(error => {
    throw new Error(`commands cannot run in this host (${String(error).slice(0, 100)})`)
  })
  const { rows, self } = await sessions($)
  const now = await $.clock.now()

  // Repositories come from where sessions ran, and from worktree paths they used.
  const roots = new Set<string>()
  const add = (p?: string) => {
    if (!p) return
    roots.add(p.includes(MARK) ? p.slice(0, p.indexOf(MARK)) : p)
  }
  for (const s of [...rows, self]) {
    add(s.originCwd)
    add(s.cwd)
    add(s.worktreePath)
  }
  const mains = new Set<string>()
  const repos: string[] = []
  for (const dir of roots) {
    const top = await git($, dir, ['rev-parse', '--show-toplevel'])
    const common = await git($, dir, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
    if (!top.ok || !common.ok || !common.out.endsWith('/.git')) continue
    const repo = common.out.slice(0, -5)
    if (!mains.has(repo)) {
      mains.add(repo)
      repos.push(repo)
    }
  }

  const removable: Entry[] = []
  const protectedRows: Entry[] = []
  for (const repo of repos) {
    const listed = await git($, repo, ['worktree', 'list', '--porcelain'])
    if (!listed.ok) continue
    const repoName = repo.split('/').pop() ?? repo
    for (const wt of parseWorktrees(listed.out).slice(1)) {
      if (!wt.path.startsWith(repo + MARK)) continue // not Claude Code-managed
      const touching = rows.filter(
        s => !s.isArchived && (s.worktreePath === wt.path || [s.cwd, s.originCwd].some(p => p && inside(p, wt.path))),
      )
      const linked: Session[] = []
      let unreadable = false
      for (const s of touching) {
        const f = await full($, s.sessionId)
        if (f && f.sessionId === s.sessionId) linked.push(f)
        else unreadable = true
      }
      if (self.worktreePath === wt.path) linked.push(self)
      if (unreadable) {
        protectedRows.push({
          path: wt.path,
          repo,
          label: `${repoName} · ${wt.branch ?? 'detached'}`,
          detail: 'a linked session could not be read',
        })
        continue
      }
      const why = await inspect($, repo, wt, linked, self, mains, now)
      const entry: Entry = {
        path: wt.path,
        repo,
        label: `${repoName} · ${wt.branch ?? 'detached'}`,
        detail: why ?? 'clean, merged, no live session',
      }
      ;(why ? protectedRows : removable).push(entry)
    }
  }

  return { removable, protectedRows }
}

async function scan($: EngineInterface, note = '') {
  await update($, view, (v): View => ({ ...v, note: '', phase: 'busy' }))
  try {
    const found = await find($)
    await update($, view, (): View => ({ ...found, phase: 'preview', isFailed: false, note }))
  } catch (error) {
    await update($, view, (): View => ({
      removable: [],
      protectedRows: [],
      phase: 'preview',
      isFailed: true,
      note: `Scan failed, nothing was checked: ${String(error).slice(0, 240)}`,
    }))
  }
}

async function confirm($: EngineInterface) {
  const shown = await read($, view)
  if (shown.phase !== 'confirm') return
  await update($, view, (v): View => ({ ...v, phase: 'busy' }))

  // Check again: only what was previewed and still qualifies is removed.
  const still = await find($).then(f => f.removable).catch(() => null)
  if (still === null) return scan($) // shows the failure instead of removing anything
  const targets = shown.removable.filter(e => still.some(s => s.path === e.path))
  let done = 0
  const failures: string[] = []
  for (const t of targets) {
    // No --force: git itself refuses a dirty or locked worktree. Branches are kept.
    const r = await $.process
      .run(['git', 'worktree', 'remove', t.path], { cwd: t.repo, timeoutMs: 120_000 })
      .catch(() => null)
    if (r?.exitCode === 0) done++
    else failures.push(`${t.label}: ${(r?.stderr ?? 'failed').trim().slice(0, 120)}`)
  }
  const dropped = shown.removable.length - targets.length
  await scan(
    $,
    `Removed ${done} of ${shown.removable.length}.` +
      (dropped ? ` ${dropped} no longer qualified.` : '') +
      (failures.length ? ` ${failures.join('; ')}` : '') +
      ' Branches were kept.',
  )
}

async function open($: EngineInterface) {
  await $.ui.open({ id: PANE, title: 'Clean worktrees' })
  await scan($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'clean-worktrees',
      description: 'Remove unused Claude Code git worktrees (preview first)',
    })
    return next(e)
  })

  on('command.run', { command: 'clean-worktrees' }, async $ => {
    await open($)
    return { text: 'Clean worktrees pane opened.' }
  })

  // The line under the prompt, shared with other mods: draw, then pass it on.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" gap={1}>
        <Button key="clean-worktrees" plain label="🌳 Clean worktrees" onPress={() => open($)} />
        {await next(e)}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const v = await read($, view)

    if (v.phase === 'busy') return <Text dimColor>Scanning…</Text>

    // A failed scan shows the error and a retry, never "0 removable, 0 protected".
    if (v.isFailed)
      return (
        <Box flexDirection="column" gap={1}>
          <Text>{v.note}</Text>
          <Button key="retry" label="Retry" onPress={() => scan($)} />
        </Box>
      )

    if (v.phase === 'confirm')
      return (
        <Box flexDirection="column" gap={1}>
          <Text bold>Remove these {v.removable.length} worktrees?</Text>
          <Box flexDirection="column">
            {v.removable.map(i => (
              <Text>{i.path}</Text>
            ))}
          </Box>
          <Text>Branches are kept. Git refuses anything that has changed since the preview.</Text>
          <Box gap={1}>
            <Button key="confirm" label="Confirm remove" onPress={() => confirm($)} />
            <Button
              key="cancel"
              label="Cancel"
              onPress={() => update($, view, (s): View => ({ ...s, phase: 'preview' }))}
            />
          </Box>
        </Box>
      )

    return (
      <Box flexDirection="column" gap={1}>
        {v.note !== '' && <Text>{v.note}</Text>}
        <Box flexDirection="column">
          <Text bold>{v.removable.length} removable</Text>
          {v.removable.map(i => (
            <Text>
              {i.label} <Text dimColor>{i.path}</Text>
            </Text>
          ))}
        </Box>
        <Box flexDirection="column">
          <Text bold>{v.protectedRows.length} protected</Text>
          {v.protectedRows.map(i => (
            <Text>
              {i.label} <Text dimColor>· {i.detail}</Text>
            </Text>
          ))}
        </Box>
        <Box gap={1}>
          {v.removable.length > 0 && (
            <Button
              key="act"
              label={`Remove ${v.removable.length}…`}
              onPress={() => update($, view, (s): View => ({ ...s, phase: 'confirm' }))}
            />
          )}
          <Button key="rescan" label="Rescan" onPress={() => scan($)} />
        </Box>
      </Box>
    )
  })
}
