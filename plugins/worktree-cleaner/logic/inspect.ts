import type { EngineInterface } from 'claude-code'

import { ancestry, git, hasGitFile } from '../services/git'
import type { Session, Worktree } from '../types'
import { isInside, sessionProtection } from './protection'
import { baseRef, squashProtection } from './squash-merge'

export type Candidate = {
  repo: string
  worktree: Worktree
  /** The sessions using this worktree, each read in full. */
  linked: Session[]
  self: Session
  mainCheckouts: ReadonlySet<string>
  now: number
}

/**
 * Why a worktree must be kept, or null when it may be removed. A check that
 * cannot run protects it.
 */
export async function inspect($: EngineInterface, candidate: Candidate): Promise<string | null> {
  const { repo, worktree, linked, self, mainCheckouts, now } = candidate
  if (worktree.isLocked) return 'locked'
  if (worktree.isPrunable) return 'missing on disk (prune manually)'
  if (mainCheckouts.has(worktree.path)) return 'main working directory'
  if (self.cwd && (isInside(self.cwd, worktree.path) || isInside(worktree.path, self.cwd))) return 'current session'
  for (const session of linked) {
    const why = sessionProtection(session, now)
    if (why) return why
  }
  // Ownership is asked of git, not read from the path: it must be a linked
  // checkout of this repo, and git must agree on where it is.
  const top = await git($, worktree.path, ['rev-parse', '--show-toplevel'])
  const common = await git($, worktree.path, ['rev-parse', '--git-common-dir'])
  const isLinked = await hasGitFile($, worktree.path)
  if (!top.ok || top.out !== worktree.path || !common.ok || !isLinked)
    return 'ownership not verifiable'
  const main = await git($, worktree.path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  if (!main.ok || !(main.out === `${repo}/.git` || main.out.startsWith(repo + '/')))
    return 'ownership not verifiable'

  const status = await git($, worktree.path, ['status', '--porcelain=v1', '--untracked-files=all'])
  if (!status.ok) return 'status not readable'
  if (status.out !== '') return 'uncommitted or untracked changes'

  const head = await git($, worktree.path, ['rev-parse', '--verify', 'HEAD'])
  if (!head.ok) return 'HEAD not readable'
  const base = await baseRef($, repo)
  if (!base) return 'no base branch to compare with'
  const merged = await ancestry($, worktree.path, head.out, base)
  if (merged === 'yes') return null
  if (merged === 'unknown') return 'merge state not verifiable'
  return squashProtection($, repo, worktree.branch, head.out, base)
}
