# worktree-cleaner

Removes unused Claude Code git worktrees (under `<repo>/.claude/worktrees/`), after a preview.

```text
/plugin install worktree-cleaner --marketplace amirbena/claude-code-mods
```

## Use

Run `/clean-worktrees`, or press **Clean worktrees** under the prompt. The pane lists removable and protected worktrees with the reason for each. Nothing is removed until you confirm.

## Safety

A worktree is removable only when it is clean (no uncommitted or untracked files), its HEAD is merged into the base branch (or a squash-merged pull request confirms it), git confirms it is a linked checkout of the repository, and no live session uses it.

Protected: worktrees of the current, pinned, running, remote or recently active (7 days) sessions, locked or missing worktrees, and any whose ownership or merge state cannot be verified. The main working directory is never touched, removal never uses `--force`, and branches are never deleted.

## Limitations

- **Git-ignored files are deleted with the worktree** (for example a local `.env` or build output). Git does not count them as changes. Copy anything you need first.
- If the current session runs from a repository's root, all of that repository's worktrees are shown as protected.
- Repositories are found from the sessions the app lists; a repository with no listed session is not scanned.
- Claude Desktop only. Scanning stops with an error at 500 sessions or more.
- A session list too large to return directly is taken from the complete structured result, or read from the copy Claude Code saves in the current session's `tool-results` folder. If neither is available and complete (the copy is elsewhere, over 4 MiB, unreadable or cut off), the scan fails and nothing is offered. Checked with a read-only scan in Claude Desktop.
- Uses the local base branch and remote-tracking refs; fetch first if a recent merge is not recognized.
