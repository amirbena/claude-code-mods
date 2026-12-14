import type { EngineInterface } from 'claude-code'

import { GIT_TIMEOUT_MS, HOST_ERROR_CHARS, REMOVE_TIMEOUT_MS } from '../constants/worktrees'
import type { Worktree } from '../types'
import { errorText } from '../utils/errors'

/** `ok` is false both when git refused and when it could not be run. */
export type GitResult = { ok: boolean; out: string }

export type Ancestry = 'yes' | 'no' | 'unknown'

/** No shell, a fixed argv; a failure to run is a failed check, never a pass. */
export async function git($: EngineInterface, cwd: string, args: string[]): Promise<GitResult> {
  try {
    const ran = await $.process.run(['git', ...args], { cwd, timeoutMs: GIT_TIMEOUT_MS })
    return { ok: ran.exitCode === 0, out: ran.stdout.trim() }
  } catch {
    return { ok: false, out: '' }
  }
}

/** Throws where the host cannot run commands at all. */
export async function assertCommandsRun($: EngineInterface): Promise<void> {
  await $.process.run(['git', '--version']).catch(error => {
    throw new Error(`commands cannot run in this host (${errorText(error, HOST_ERROR_CHARS)})`)
  })
}

/** A linked worktree has a `.git` file; a main checkout has a directory. */
export async function hasGitFile($: EngineInterface, path: string): Promise<boolean> {
  const stat = await $.fs.stat(`${path}/.git`).catch(() => null)
  return stat?.kind === 'file'
}

/** `git merge-base --is-ancestor`: exit 0 is yes, 1 is no, anything else is unknown. */
export async function ancestry($: EngineInterface, cwd: string, commit: string, of: string): Promise<Ancestry> {
  const ran = await $.process.run(['git', 'merge-base', '--is-ancestor', commit, of], { cwd }).catch(() => null)
  if (ran?.exitCode === 0) return 'yes'
  return ran?.exitCode === 1 ? 'no' : 'unknown'
}

/**
 * Removes one worktree and keeps its branch. Never `--force`: git itself then
 * refuses a dirty or locked worktree. Null on success, else what git said.
 */
export async function removeWorktree($: EngineInterface, repo: string, path: string): Promise<string | null> {
  const ran = await $.process
    .run(['git', 'worktree', 'remove', path], { cwd: repo, timeoutMs: REMOVE_TIMEOUT_MS })
    .catch(() => null)
  return ran?.exitCode === 0 ? null : (ran?.stderr ?? 'failed')
}

const PATH_LINE = 'worktree '
const HEAD_LINE = 'HEAD '
const BRANCH_LINE = 'branch '

export function parseWorktrees(porcelain: string): Worktree[] {
  const rows: Worktree[] = []
  for (const block of porcelain.split(/\n\s*\n/)) {
    const row: Worktree = { path: '', isLocked: false, isPrunable: false }
    for (const line of block.split('\n')) {
      if (line.startsWith(PATH_LINE)) row.path = line.slice(PATH_LINE.length)
      else if (line.startsWith(HEAD_LINE)) row.head = line.slice(HEAD_LINE.length)
      else if (line.startsWith(BRANCH_LINE)) row.branch = line.slice(BRANCH_LINE.length).replace('refs/heads/', '')
      else if (line === 'locked' || line.startsWith('locked ')) row.isLocked = true
      else if (line === 'prunable' || line.startsWith('prunable ')) row.isPrunable = true
    }
    if (row.path) rows.push(row)
  }
  return rows
}
