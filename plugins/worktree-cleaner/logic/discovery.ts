import type { EngineInterface } from 'claude-code'

import { WORKTREE_MARK } from '../constants/worktrees'
import { git } from '../services/git'
import type { Session } from '../types'

const GIT_DIR_SUFFIX = '/.git'

/** The directories sessions ran in; a worktree path stands for the checkout above it. */
export function sessionDirs(sessions: Session[]): Set<string> {
  const dirs = new Set<string>()
  for (const session of sessions) {
    for (const path of [session.originCwd, session.cwd, session.worktreePath]) {
      if (!path) continue
      dirs.add(path.includes(WORKTREE_MARK) ? path.slice(0, path.indexOf(WORKTREE_MARK)) : path)
    }
  }
  return dirs
}

/** The main checkouts of the repositories those directories belong to. */
export async function mainCheckoutsOf($: EngineInterface, dirs: Set<string>): Promise<Set<string>> {
  const checkouts = new Set<string>()
  for (const dir of dirs) {
    const top = await git($, dir, ['rev-parse', '--show-toplevel'])
    const common = await git($, dir, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
    if (!top.ok || !common.ok || !common.out.endsWith(GIT_DIR_SUFFIX)) continue
    checkouts.add(common.out.slice(0, -GIT_DIR_SUFFIX.length))
  }
  return checkouts
}
