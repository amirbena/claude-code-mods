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
- Looks at no more than 500 sessions per scan.
- The delete guard covers only calls that include a session you just confirmed; other delete requests are handled by the app's own approval.
