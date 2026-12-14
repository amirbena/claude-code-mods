import { DAY_MS, RESTING_STATES } from '../constants/sessions'
import type { Session } from '../types'

export function hasWorktree(session: Session): boolean {
  return (
    Boolean(session.branch || session.worktreePath || session.worktreeName) ||
    Boolean(session.cwd?.includes('/.claude/worktrees/'))
  )
}

function isResting(session: Session): boolean {
  return session.isRunning === false && RESTING_STATES.includes(session.state ?? '')
}

/** An unreadable date compares false, so such a session never matches. */
export function isInactive(session: Session, cutoff: number): boolean {
  return Date.parse(session.lastActivityAt ?? '') < cutoff
}

/** Why a session may not be touched, judged from the list alone, or null. */
export function blocker(session: Session, rows: Session[]): string | null {
  if (session.pinned) return 'pinned'
  if (!isResting(session)) return 'active or running'
  if (hasWorktree(session)) return 'has a worktree or branch'
  if (rows.some(row => row.nestedUnder === session.sessionId || row.startedBy === session.sessionId))
    return 'has side sessions'
  return null
}

/**
 * The second check, on the session read in full, because the list omits worktree
 * details. `full` is null when that read failed, which blocks the session.
 */
export function fullReadBlocker(row: Session, full: Session | null, cutoff: number): string | null {
  const isVerified =
    full !== null &&
    full.sessionId === row.sessionId &&
    full.isRemote === false &&
    typeof full.cwd === 'string' &&
    full.cwd === full.originCwd &&
    !hasWorktree(full)
  if (!isVerified) return 'worktree not verifiable'
  if (full.pinned) return 'pinned'
  if (!isResting(full) || !isInactive(full, cutoff)) return 'active or running'
  return null
}

export function inactiveDays(session: Session, now: number): number {
  return Math.floor((now - Date.parse(session.lastActivityAt!)) / DAY_MS)
}
