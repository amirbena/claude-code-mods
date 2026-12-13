import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Item, View } from '../types'

const PANE = 'session-cleaner'
const API = 'mcp__ccd_session_mgmt__'
const BATCH = 25 // the app's limit for one delete approval card
const DAY = 86_400_000
const RESTING = ['idle', 'unread', 'failed']

type Session = {
  sessionId: string
  title?: string
  cwd?: string
  originCwd?: string
  branch?: string
  worktreePath?: string
  worktreeName?: string
  isRemote?: boolean
  isRunning?: boolean
  isArchived?: boolean
  pinned?: boolean
  state?: string
  nestedUnder?: string
  startedBy?: string
  lastActivityAt?: string
}

const view = atom({ plugin: 'session-cleaner', key: 'view' } as const, {
  days: 7,
  mode: 'archive',
  phase: 'preview',
  eligible: [],
  skipped: {},
  note: '',
} as View)
const pendingDelete = atom(
  { plugin: 'session-cleaner', key: 'pendingDelete' } as const,
  [] as string[],
)

async function api($: EngineInterface, name: string, args: Record<string, unknown>) {
  const ran: any = await $.tool.call({ tool: API + name, ...args } as any)
  const text: string =
    ran.deny ??
    ran.text ??
    (typeof ran.result === 'string'
      ? ran.result
      : (ran.result ?? []).map((b: any) => b.text ?? '').join(''))
  if (ran.deny || ran.isError) throw new Error(text)
  return text
}

const list = async ($: EngineInterface): Promise<Session[]> =>
  JSON.parse(await api($, 'list_sessions', { limit: 500 }))

const get = async ($: EngineInterface, id: string): Promise<Session> =>
  JSON.parse(await api($, 'get_session', { session_id: id }))

const hasWorktree = (s: Session) =>
  Boolean(s.branch || s.worktreePath || s.worktreeName) ||
  Boolean(s.cwd?.includes('/.claude/worktrees/'))

const isResting = (s: Session) =>
  s.isRunning === false && RESTING.includes(s.state ?? '')

/** Why a session may not be touched, or null when it may. */
function blocker(s: Session, rows: Session[]): string | null {
  if (s.pinned) return 'pinned'
  if (!isResting(s)) return 'active or running'
  if (hasWorktree(s)) return 'has a worktree or branch'
  if (rows.some(r => r.nestedUnder === s.sessionId || r.startedBy === s.sessionId))
    return 'has side sessions'
  return null
}

async function find($: EngineInterface, days: number) {
  const rows = await list($)
  const self = (await get($, 'self')).sessionId
  const cutoff = (await $.clock.now()) - days * DAY
  const now = cutoff + days * DAY
  // An unreadable date compares false, so such a session never matches.
  const isOld = (s: Session) => Date.parse(s.lastActivityAt ?? '') < cutoff
  const eligible: Item[] = []
  const skipped: Record<string, number> = {}
  const skip = (why: string) => (skipped[why] = (skipped[why] ?? 0) + 1)

  for (const row of rows.filter(r => r.sessionId !== self && !r.isArchived && isOld(r))) {
    let why = blocker(row, rows)
    if (!why) {
      // The list omits worktree details, so each candidate is read in full.
      const full = await get($, row.sessionId).catch(() => null)
      const isVerified =
        full !== null &&
        full.sessionId === row.sessionId &&
        full.isRemote === false &&
        typeof full.cwd === 'string' &&
        full.cwd === full.originCwd &&
        !hasWorktree(full)
      if (!isVerified) why = 'worktree not verifiable'
      else if (full.pinned) why = 'pinned'
      else if (!isResting(full) || !isOld(full)) why = 'active or running'
    }
    if (why) skip(why)
    else
      eligible.push({
        id: row.sessionId,
        title: row.title ?? 'Untitled session',
        days: Math.floor((now - Date.parse(row.lastActivityAt!)) / DAY),
      })
  }
  eligible.sort((a, b) => b.days - a.days)

  return { eligible, skipped }
}

async function scan($: EngineInterface, change: Partial<View> = {}) {
  await update($, view, (v): View => ({ ...v, note: '', ...change, phase: 'busy' }))
  const { days } = await read($, view)
  try {
    const found = await find($, days)
    await update($, view, (v): View => ({ ...v, ...found, phase: 'preview' }))
  } catch (error) {
    await update($, view, (v): View => ({
      ...v,
      eligible: [],
      skipped: {},
      phase: 'preview',
      note: `Could not read sessions (Claude Desktop only): ${String(error).slice(0, 200)}`,
    }))
  }
}

async function confirm($: EngineInterface) {
  const shown = await read($, view)
  if (shown.phase !== 'confirm') return
  const previewed = shown.eligible.slice(0, BATCH).map(i => i.id)
  await update($, view, (v): View => ({ ...v, phase: 'busy' }))

  // Check again: only what was previewed and still qualifies is acted on.
  const still = (await find($, shown.days)).eligible
  const ids = previewed.filter(id => still.some(i => i.id === id))
  const dropped = previewed.length - ids.length
  const changed = dropped ? ` ${dropped} no longer qualified.` : ''

  if (ids.length === 0) return scan($, { note: `Nothing to do.${changed}` })

  if (shown.mode === 'delete') {
    await update($, pendingDelete, () => ids)
    await update($, view, (v): View => ({
      ...v,
      phase: 'preview',
      eligible: [],
      skipped: {},
      note: `Asked Claude to delete ${ids.length}. Approve or decline on the app's card, then rescan.${changed}`,
    }))
    await $.prompt.submit({
      asUser: true,
      text:
        `I confirmed deletion in the session-cleaner pane. Call ${API}delete_session once ` +
        `with exactly these session_ids and do not set force_worktree_cleanup: ` +
        `${JSON.stringify(ids)}. Then report what was deleted and skipped.`,
    })
    return
  }

  let failure = ''
  for (const id of ids) {
    await api($, 'archive_session', {
      session_id: id,
      reason: `Inactive for more than ${shown.days} days`,
    }).catch(error => (failure = String(error).slice(0, 200)))
  }
  const left = new Set((await list($)).filter(s => !s.isArchived).map(s => s.sessionId))
  const done = ids.filter(id => !left.has(id)).length
  await scan($, {
    note:
      `Archived ${done} of ${ids.length}.${changed}` +
      (done < ids.length && failure ? ` ${failure}` : ''),
  })
}

// The one way in, for the command and the footer button alike.
async function open($: EngineInterface) {
  await $.ui.open({ id: PANE, title: 'Clean sessions' })
  await scan($, { days: 7, mode: 'archive' })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'clean-sessions',
      description: 'Archive or delete inactive sessions (Claude Desktop)',
    })
    return next(e)
  })

  on('command.run', { command: 'clean-sessions' }, async $ => {
    await open($)
    return { text: 'Clean sessions pane opened.' }
  })

  // The line under the prompt, shared with other mods: draw, then pass it on.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" gap={1}>
        <Button key="clean-sessions" plain label="🧹 Clean sessions" onPress={() => open($)} />
        {await next(e)}
      </Box>
    )
  })

  // The model makes the delete call, so the app shows its approval card.
  // Hold that call to the confirmed list.
  on('tool.call', { tool: 'mcp__ccd_session_mgmt__delete_session' as any }, async ($, e, next) => {
    const allowed = await read($, pendingDelete)
    const input = e as unknown as {
      session_ids?: string[]
      force_worktree_cleanup?: boolean
    }
    const asked = input.session_ids ?? []
    if (!asked.some(id => allowed.includes(id))) return next(e)
    if (input.force_worktree_cleanup || !asked.every(id => allowed.includes(id)))
      return { deny: 'session-cleaner: only the confirmed sessions, without force.' }
    await update($, pendingDelete, () => [])
    return next(e)
  }).catch(($, e, next) =>
    next.called ? next(e) : { deny: 'session-cleaner: could not check this delete.' },
  )

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const v = await read($, view)
    const count = Math.min(v.eligible.length, BATCH)
    const verb = v.mode === 'archive' ? 'Archive' : 'Delete'
    const skipped = Object.entries(v.skipped)

    if (v.phase === 'busy') return <Text dimColor>Working…</Text>

    if (v.phase === 'confirm')
      return (
        <Box flexDirection="column" gap={1}>
          <Text bold>
            {verb} these {count} sessions?
          </Text>
          <Box flexDirection="column">
            {v.eligible.slice(0, BATCH).map(i => (
              <Text>
                {i.days}d · {i.title}
              </Text>
            ))}
          </Box>
          {v.mode === 'delete' && (
            <Text>Deletion cannot be undone. The app will ask once more.</Text>
          )}
          <Box gap={1}>
            <Button
              key="confirm"
              label={`Confirm ${verb.toLowerCase()}`}
              onPress={() => confirm($)}
            />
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
        <Box gap={1}>
          <Text>Inactive over</Text>
          {([7, 14, 30] as const).map(d => (
            <Button
              key={`days-${d}`}
              label={d === v.days ? `● ${d}d` : `${d}d`}
              onPress={() => scan($, { days: d })}
            />
          ))}
        </Box>
        <Box gap={1}>
          <Text>Action</Text>
          {(['archive', 'delete'] as const).map(m => (
            <Button
              key={m}
              label={`${m === v.mode ? '● ' : ''}${m === 'archive' ? 'Archive' : 'Delete'}`}
              onPress={() => update($, view, (s): View => ({ ...s, mode: m }))}
            />
          ))}
        </Box>
        {v.note !== '' && <Text>{v.note}</Text>}
        <Box flexDirection="column">
          <Text bold>{v.eligible.length} matching</Text>
          {v.eligible.slice(0, BATCH).map(i => (
            <Text>
              {i.days}d · {i.title}
            </Text>
          ))}
          {v.eligible.length > BATCH && (
            <Text dimColor>
              +{v.eligible.length - BATCH} more in later batches of {BATCH}
            </Text>
          )}
        </Box>
        {skipped.length > 0 && (
          <Text dimColor>
            Skipped: {skipped.map(([why, n]) => `${n} ${why}`).join(', ')}
          </Text>
        )}
        <Box gap={1}>
          {count > 0 && (
            <Button
              key="act"
              label={`${verb} ${count}…`}
              onPress={() => update($, view, (s): View => ({ ...s, phase: 'confirm' }))}
            />
          )}
          <Button key="rescan" label="Rescan" onPress={() => scan($)} />
        </Box>
      </Box>
    )
  })
}
