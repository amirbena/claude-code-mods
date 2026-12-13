# claude-code-mods

A collection of [Claude Code](https://claude.com/claude-code) mods, distributed as one plugin marketplace. Each mod installs, updates, disables and uninstalls on its own, and keeps its own version.

| Mod | What it does | Entry point | Desktop | CLI | Changes anything on its own? |
| --- | --- | --- | --- | --- | --- |
| [model-router](plugins/model-router) v1.0.0 | Picks Haiku, Sonnet, Opus or Fable per task, up to a ceiling you approve | `/route`, footer toggle | Yes | Yes (`/route`, status line) | No. Off until you enable it, every session |
| [session-cleaner](plugins/session-cleaner) v1.0.0 | Archives or deletes inactive sessions | `/clean-sessions`, footer button | Yes | No | No. Preview, then confirm |
| [worktree-cleaner](plugins/worktree-cleaner) v1.0.0 | Removes unused Claude Code git worktrees | `/clean-worktrees`, footer button | Yes | No | No. Preview, then confirm |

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

Each mod is versioned on its own, and the table above shows the current versions. There are two kinds of [release](https://github.com/amirbena/claude-code-mods/releases):

| Release | Tag | Title | When | ZIP files attached |
| --- | --- | --- | --- | --- |
| One mod | `<name>--v<version>` | `<name> v<version>` | that mod's shipped files changed | that mod |
| Marketplace (global) | `v<version>` | `v<version>` | every registered mod is released together | every registered mod |

The marketplace version starts at `1.0.0` and is separate from the mod versions. A marketplace release does not change them, and each mod still gets its own release and tag. Changes to documentation, tests or repository tooling alone release nothing.

The install commands above take the latest version on `main`, and `claude plugin update` brings you a change when the mod's version has changed. How releases are made is described in [CONTRIBUTING.md](CONTRIBUTING.md#releases).

## Manual download

Installing from the marketplace, as above, is the normal way and the only one that updates. As an extra option, each release has a `<name>--v<version>.zip` per mod, with the mod's folder at the root of the archive. Download it and load it for one terminal session:

```bash
claude --plugin-dir model-router--v1.0.0.zip
```

A mod loaded this way is not installed: pass the option each time, and download a newer ZIP to update. Do not also keep the same mod installed, or both copies run. Loading these ZIPs was checked with Claude Code 2.1.345 in the CLI. Desktop has not been checked. GitHub's own "Source code" archives hold the whole repository and are not these files.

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

Update the marketplace first, so that Claude Code sees the new version, then the mod. Restart the session (or run `/reload-plugins`) to load it. In a terminal session you can instead open `/plugin`, choose the mod on the **Installed** tab and select **Update now**. There is no need to uninstall first.

## Automatic updates

Claude Code supports them, but they are **off by default** for third-party marketplaces such as this one. To turn them on, open `/plugin` in a terminal session, go to **Marketplaces**, select `claude-code-mods` and enable auto-update. Or set it in `~/.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "claude-code-mods": {
      "source": { "source": "github", "repo": "amirbena/claude-code-mods" },
      "autoUpdate": true
    }
  }
}
```

Claude Code then checks in the background during interactive sessions, and a new version loads at the next start or after `/reload-plugins`. `DISABLE_AUTOUPDATER=1` turns this off too, unless `FORCE_AUTOUPDATE_PLUGINS=1` is set. This follows the [Claude Code documentation](https://code.claude.com/docs/en/discover-plugins) and has not been tried with this marketplace, in the CLI or in Desktop.

## Compatibility and verification status

- Automated tests (`claude plugin test`) cover all three mods.
- Updating was tested with Claude Code 2.1.345: an installed model-router went from `1.0.0` to `1.1.0` with `marketplace update` followed by `plugin update`, without reinstalling. `plugin update` on its own still reported `1.0.0` as the latest. The test used a copy of this repository served over git HTTP on the same machine; loading the new version in a restarted session, and updating from Desktop, were not checked.
- Installing and updating from this GitHub repository, automatic updates and `uninstall` have **not been run end to end yet**.
- The model-router's activation dialogs, escalation approval, decline and `/clear` were tried by hand in a terminal with Claude Code 2.1.345. Its Desktop footer toggle and dialogs, and anything involving Fable, are **not verified by hand**.
- session-cleaner and worktree-cleaner use the Desktop app's session tools, so they do not work in the CLI, in cloud sessions or in non-interactive (`-p`) runs.

## Safety and limitations

- session-cleaner can delete sessions, which cannot be undone. worktree-cleaner deletes directories. Both show a preview and wait for confirmation. Read each mod's README first.
- model-router changes which model answers, which affects cost and quality. Switching models drops the prompt cache.
- Mods run with your permissions. Read the source before installing any mod, including these.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI coding agents follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)
