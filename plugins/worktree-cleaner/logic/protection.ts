import { DAY_MS, RECENT_DAYS, RESTING_STATES } from '../constants/worktrees'
import type { Session } from '../types'

export function isInside(path: string, dir: string): boolean {
  return path === dir || path.startsWith(dir.replace(/\/$/, '') + '/')
}

function isResting(session: Session): boolean {
  return session.isRunning === false && RESTING_STATES.includes(session.state ?? '')
}

/** Why a session protects the worktree it uses, or null when it does not. */
export function sessionProtection(session: Session, now: number): string | null {
  if (session.isArchived) return null
  if (session.pinned) return 'pinned session'
  if (session.isRunning !== false || !isResting(session)) return 'active or running session'
  if (session.isRemote) return 'remote session'
  const lastActive = Date.parse(session.lastActivityAt ?? '')
  // An unreadable date counts as recent.
  if (!(lastActive < now - RECENT_DAYS * DAY_MS)) return `session active within ${RECENT_DAYS} days`
  return null
}
