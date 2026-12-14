import type { EngineInterface } from 'claude-code'

import { GITHUB_TIMEOUT_MS, MERGED_PR_LIMIT } from '../constants/worktrees'

export type PullRequest = {
  number: number
  headRefOid: string
  baseRefName: string
  isCrossRepository: boolean
  mergeCommit?: { oid: string } | null
}

/** The merged pull requests from `branch`, or why they could not be read. */
export async function mergedPullRequests(
  $: EngineInterface,
  repo: string,
  branch: string,
): Promise<PullRequest[] | 'failed' | 'unreadable'> {
  const ran = await $.process
    .run(
      ['gh', 'pr', 'list', '--head', branch, '--state', 'merged', '--limit', String(MERGED_PR_LIMIT),
        '--json', 'number,headRefOid,baseRefName,isCrossRepository,mergeCommit'],
      { cwd: repo, timeoutMs: GITHUB_TIMEOUT_MS },
    )
    .catch(() => null)
  if (ran === null || ran.exitCode !== 0) return 'failed'
  try {
    return JSON.parse(ran.stdout) as PullRequest[]
  } catch {
    return 'unreadable'
  }
}
