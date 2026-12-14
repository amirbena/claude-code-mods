# session-cleaner

Archives or deletes inactive Claude Desktop sessions, after a preview.

```text
/plugin install session-cleaner --marketplace amirbena/claude-code-mods
```

## Use

Run `/clean-sessions`, or press **Clean sessions** under the prompt. Choose sessions inactive for more than 7, 14 or 30 days, choose **Archive** (default) or **Delete**, review the list and confirm. Batches hold at most 25.

## Safety

- Nothing happens until you confirm, and the list is checked again at confirmation.
- Skipped: the current, pinned, running and remote sessions, sessions with side sessions, and any session with a worktree or branch, or whose worktree ownership cannot be verified.
- Delete is sent to Claude as a prompt so that the app shows its own approval card. The mod refuses a delete call that goes beyond the confirmed list or forces worktree cleanup.
- Archived sessions can be restored from the Archived list. **Deleted sessions cannot be restored.**

## Limitations

- Claude Desktop only.
- Scanning stops with an error at 500 sessions or more, because the list may be incomplete.
- A session list too large to return directly is taken from the complete structured result, or read from the copy Claude Code saves in the current session's `tool-results` folder. If neither is available and complete (the copy is elsewhere, over 4 MiB, unreadable or cut off), the scan fails and nothing is offered. Checked with a read-only scan in Claude Desktop.
- The delete guard covers only calls that include a session you just confirmed; other delete requests are handled by the app's own approval.
