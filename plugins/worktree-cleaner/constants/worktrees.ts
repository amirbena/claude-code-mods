export const WORKTREE_MARK = '/.claude/worktrees/'
export const DAY_MS = 86_400_000
export const RECENT_DAYS = 7 // a session this recently active still protects its worktree
export const RESTING_STATES = ['idle', 'unread', 'failed']

export const GIT_TIMEOUT_MS = 60_000
export const GITHUB_TIMEOUT_MS = 30_000
export const REMOVE_TIMEOUT_MS = 120_000
export const MERGED_PR_LIMIT = 30

// How much of a failure is shown, by where it appears.
export const HOST_ERROR_CHARS = 100
export const REMOVE_ERROR_CHARS = 120
export const SCAN_ERROR_CHARS = 240
