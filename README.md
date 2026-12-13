# claude-code-mods

A collection of [Claude Code](https://claude.com/claude-code) mods, distributed as one plugin marketplace. Each mod installs, updates, disables and uninstalls on its own, and keeps its own version.

| Mod | What it does | Entry point | Desktop | CLI | Changes anything on its own? |
| --- | --- | --- | --- | --- | --- |
| [model-router](plugins/model-router) 0.3.0 | Picks Haiku, Sonnet or Opus per task, within a baseline you approve | `/route`, footer toggle | Yes | Yes (`/route`, status line) | No. Off until you enable it, every session |
| [session-cleaner](plugins/session-cleaner) 0.2.0 | Archives or deletes inactive sessions | `/clean-sessions`, footer button | Yes | No | No. Preview, then confirm |
| [worktree-cleaner](plugins/worktree-cleaner) 0.1.0 | Removes unused Claude Code git worktrees | `/clean-worktrees`, footer button | Yes | No | No. Preview, then confirm |

## Prerequisites

- Claude Code **2.1.345 or later**. This is the version the mods were tested with. On 2.1.332 the model-router's footer toggle is not drawn (`/route` still works). Other versions are untested.
- Mods (plugin hook modules) must be available in your installation; an organization policy can disable them.
- `git` for worktree-cleaner. The [GitHub CLI](https://cli.github.com) (`gh`), signed in, is optional and lets it recognize squash-merged branches.

## Install

Register the marketplace once, then install the mods you want.

```bash
claude plugin marketplace add amirbena/claude-code-mods
```

```bash
claude plugin install model-router@claude-code-mods
```

```bash
claude plugin install session-cleaner@claude-code-mods
```

```bash
claude plugin install worktree-cleaner@claude-code-mods
```

Inside a terminal session you can do both steps at once:

```text
/plugin install model-router --marketplace amirbena/claude-code-mods
```

In the Desktop app, `/plugin` is not available: use **+** next to the prompt box, then **Plugins**, **Add marketplace** (`amirbena/claude-code-mods`), then **Add plugin**. These Desktop menu steps have not been verified for this repository.

If you already installed one of these mods from a local folder, uninstall that copy first. Two copies of one mod both run.

## Versions and releases

Each mod is versioned on its own, and the table above shows the current versions. From `1.0.0` on, every release has a `<name>-v<version>` tag and [release notes](https://github.com/amirbena/claude-code-mods/releases). The install commands take the latest version on `main`, and `claude plugin update` brings you a change when the mod's version has changed. How releases are made is described in [CONTRIBUTING.md](CONTRIBUTING.md#releases).

## Update, disable, uninstall

Replace `model-router` with any mod name.

```bash
claude plugin marketplace update claude-code-mods
```

```bash
claude plugin update model-router@claude-code-mods
```

```bash
claude plugin disable model-router@claude-code-mods
```

```bash
claude plugin enable model-router@claude-code-mods
```

```bash
claude plugin uninstall model-router@claude-code-mods
```

To remove the marketplace itself:

```bash
claude plugin marketplace remove claude-code-mods
```

Restart the session (or run `/reload-plugins`) after an update.

## Compatibility and verification status

- Automated tests (`claude plugin test`) cover all three mods.
- The install, update and uninstall commands above match the CLI's help, but installing from this GitHub repository has **not been run end to end yet**.
- The model-router's baseline dialog and escalation approval are **not yet verified by hand** in Desktop or in a terminal.
- session-cleaner and worktree-cleaner use the Desktop app's session tools, so they do not work in the CLI, in cloud sessions or in non-interactive (`-p`) runs.

## Safety and limitations

- session-cleaner can delete sessions, which cannot be undone. worktree-cleaner deletes directories. Both show a preview and wait for confirmation. Read each mod's README first.
- model-router changes which model answers, which affects cost and quality. Switching models drops the prompt cache.
- Mods run with your permissions. Read the source before installing any mod, including these.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI coding agents follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)
