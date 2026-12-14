import type { EngineInterface } from 'claude-code'

import { SCAN_ERROR_CHARS, WORKTREE_MARK } from '../constants/worktrees'
import { mainCheckoutsOf, sessionDirs } from '../logic/discovery'
import { inspect } from '../logic/inspect'
import { isInside } from '../logic/protection'
import { assertCommandsRun, git, parseWorktrees } from '../services/git'
import { getSession, listSessions } from '../services/sessions'
import { updateView } from '../state/view'
import type { Entry, Scan, Session, Worktree } from '../types'
import { errorText } from '../utils/errors'

/**
 * The sessions using a worktree, each read in full because the list leaves out
 * some fields (isRemote, originCwd). `isUnreadable` when any read failed.
 */
async function linkedSessions($: EngineInterface, path: string, rows: Session[], self: Session) {
  const touching = rows.filter(
    row => !row.isArchived && (row.worktreePath === path || [row.cwd, row.originCwd].some(p => p && isInside(p, path))),
  )
  const linked: Session[] = []
  let isUnreadable = false
  for (const row of touching) {
    const full = await getSession($, row.sessionId).catch(() => null)
    if (full && full.sessionId === row.sessionId) linked.push(full)
    else isUnreadable = true
  }
  if (self.worktreePath === path) linked.push(self)
  return { linked, isUnreadable }
}

/** A row of the preview; `why` is what protects the worktree, or null. */
function entryFor(repo: string, worktree: Worktree, why: string | null): Entry {
  const repoName = repo.split('/').pop() ?? repo
  return {
    path: worktree.path,
    repo,
    label: `${repoName} · ${worktree.branch ?? 'detached'}`,
    detail: why ?? 'clean, merged, no live session',
  }
}

/** Sorts every Claude Code worktree of the sessions' repositories into removable and protected. */
export async function find($: EngineInterface): Promise<Scan> {
  // If this host cannot run commands, say so instead of calling every worktree unverifiable.
  await assertCommandsRun($)
  const rows = await listSessions($)
  const self = await getSession($, 'self')
  const now = await $.clock.now()
  const mainCheckouts = await mainCheckoutsOf($, sessionDirs([...rows, self]))

  const removable: Entry[] = []
  const protectedRows: Entry[] = []
  for (const repo of mainCheckouts) {
    const listed = await git($, repo, ['worktree', 'list', '--porcelain'])
    if (!listed.ok) continue
    // The first record is the main checkout itself.
    for (const worktree of parseWorktrees(listed.out).slice(1)) {
      if (!worktree.path.startsWith(repo + WORKTREE_MARK)) continue // not Claude Code-managed
      const { linked, isUnreadable } = await linkedSessions($, worktree.path, rows, self)
      const why = isUnreadable
        ? 'a linked session could not be read'
        : await inspect($, { repo, worktree, linked, self, mainCheckouts, now })
      ;(why ? protectedRows : removable).push(entryFor(repo, worktree, why))
    }
  }

  return { removable, protectedRows }
}

/** A failed scan offers nothing: it shows the error, never an empty result. */
export async function scan($: EngineInterface, note = ''): Promise<void> {
  await updateView($, was => ({ ...was, note: '', phase: 'busy' }))
  try {
    const found = await find($)
    await updateView($, () => ({ ...found, phase: 'preview', isFailed: false, note }))
  } catch (error) {
    await updateView($, () => ({
      removable: [],
      protectedRows: [],
      phase: 'preview',
      isFailed: true,
      note: `Scan failed, nothing was checked: ${errorText(error, SCAN_ERROR_CHARS)}`,
    }))
  }
}
