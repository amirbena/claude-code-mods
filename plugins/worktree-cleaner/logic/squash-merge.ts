import type { EngineInterface } from 'claude-code'

import { ancestry, git } from '../services/git'
import { mergedPullRequests } from '../services/github'

export async function baseRef($: EngineInterface, repo: string): Promise<string | null> {
  const head = await git($, repo, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
  const tries = [head.ok ? head.out : '', 'origin/main', 'origin/master', 'main', 'master'].filter(Boolean)
  for (const ref of tries) if ((await git($, repo, ['rev-parse', '--verify', '--quiet', ref])).ok) return ref
  return null
}

/**
 * A squash merge leaves no ancestry, so only GitHub can say a branch was merged.
 * Null when a merged PR from this branch ended at exactly this HEAD and its merge
 * commit is on the local base; otherwise the reason the worktree stays protected.
 */
export async function squashProtection(
  $: EngineInterface,
  repo: string,
  branch: string | undefined,
  head: string,
  base: string,
): Promise<string | null> {
  if (!branch) return `commits not merged into ${base}`
  const prs = await mergedPullRequests($, repo, branch)
  if (prs === 'failed') return `commits not merged into ${base}; PR lookup failed`
  if (prs === 'unreadable') return `commits not merged into ${base}; PR lookup unreadable`
  const baseName = base.replace(/^origin\//, '')
  const same = prs.filter(pr => !pr.isCrossRepository && pr.baseRefName === baseName)
  const match = same.find(pr => pr.headRefOid === head && pr.mergeCommit?.oid)
  if (!match) {
    return same.length
      ? `commits beyond merged PR #${same[0]!.number}`
      : `commits not merged into ${base}`
  }
  // The merge commit must be on the local base ref, or the merge is not confirmed.
  const onBase = await ancestry($, repo, match.mergeCommit!.oid, base)
  if (onBase !== 'yes') return `PR #${match.number} merged, but ${base} lacks it locally (fetch first)`
  return null
}
