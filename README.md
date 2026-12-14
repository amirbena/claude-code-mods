# claude-code-mods

Small add-ons ("mods") for [Claude Code](https://claude.com/claude-code): route tasks to the right model, and clean up old sessions and worktrees. Install only the ones you want; each installs, updates and uninstalls on its own.

| Mod | What it does | Entry point | Desktop | CLI | Changes anything on its own? |
| --- | --- | --- | --- | --- | --- |
| [model-router](plugins/model-router) v1.1.3 | Picks Haiku, Sonnet, Opus or Fable per task, up to a ceiling you approve | `/route`, footer toggle | Yes | Yes (`/route`, status line) | No. Off until you enable it, every session |
| [session-cleaner](plugins/session-cleaner) v1.0.2 | Archives or deletes inactive sessions | `/clean-sessions`, footer button | Yes | No | No. Preview, then confirm |
| [worktree-cleaner](plugins/worktree-cleaner) v1.0.2 | Removes unused Claude Code git worktrees | `/clean-worktrees`, footer button | Yes | No | No. Preview, then confirm |

[Quick start](#quick-start) · [Getting started](#getting-started) · [Update and remove](#update-disable-uninstall) · [Safety](#safety-and-limitations)

## Quick start

You need:

- Claude Code **2.1.345 or later**, the version the mods were tested with. On 2.1.332 the model-router's footer toggle is not drawn (`/route` still works). Other versions are untested.
- Mods (plugin hook modules) available in your installation; an organization policy can disable them.
- For worktree-cleaner, `git`. The [GitHub CLI](https://cli.github.com) (`gh`), signed in, is optional and lets it recognize squash-merged branches.

session-cleaner and worktree-cleaner work **only in the Desktop app**.

You do not need the whole collection: register the marketplace once, then install any one mod. The steps below use `model-router`; replace it with `session-cleaner` or `worktree-cleaner` as you like.

If you already installed one of these mods from a local folder, uninstall that copy first. Two copies of one mod both run.

### Desktop app

1. Register the marketplace. In your computer's **terminal** (not the Claude prompt box), run:

   ```bash
   claude plugin marketplace add amirbena/claude-code-mods
   ```

   The terminal and the Desktop app's local sessions share plugin settings.
2. In the Desktop app's **Code** tab, click **+** next to the prompt box, then **Add plugins** (or **Plugins**, then **Browse plugins**).
3. Select the mod you want and install it for your user account.
4. Start a new session.

The menu steps follow the [Claude Code Desktop documentation](https://code.claude.com/docs/en/desktop); labels can differ between versions, and installing through these menus has not been tested for this repository. If you prefer, do the CLI steps below instead and then open a new Desktop session.

### CLI

**Either** run these in your **terminal**:

1. Register the marketplace (once):

   ```bash
   claude plugin marketplace add amirbena/claude-code-mods
   ```

2. Install a mod:

   ```bash
   claude plugin install model-router@claude-code-mods
   ```

3. Start Claude Code with `claude`.

**Or** type this **inside a running Claude Code terminal session**, then run `/reload-plugins`:

```text
/plugin install model-router --marketplace amirbena/claude-code-mods
```

The other mods install the same way (`session-cleaner@claude-code-mods`, `worktree-cleaner@claude-code-mods`), but remember that they do nothing in the CLI.

## Getting started

Type these **in the Claude Code prompt**, not in your terminal.

| Mod | Do this | What happens |
| --- | --- | --- |
| [model-router](plugins/model-router/README.md) | `/route on`, or the toggle under the prompt (Desktop) | Asks you to enable it and, where there is a choice, for the highest model it may use without asking. `/route` shows the status, `/route off` turns it off. It starts off in every session. |
| [session-cleaner](plugins/session-cleaner/README.md) (Desktop) | `/clean-sessions`, or **Clean sessions** under the prompt | Pick an age and **Archive** or **Delete**, review the list, then confirm. |
| [worktree-cleaner](plugins/worktree-cleaner/README.md) (Desktop) | `/clean-worktrees`, or **Clean worktrees** under the prompt | Lists removable and protected worktrees with reasons. Nothing is removed until you confirm. |

If a command is not recognized, start a new session.

## Update, disable, uninstall

Run these in your **terminal**. Replace `model-router` with any mod name.

Update (refresh the marketplace first, so Claude Code sees the new version):

```bash
claude plugin marketplace update claude-code-mods
```

```bash
claude plugin update model-router@claude-code-mods
```

Then restart the session, or run `/reload-plugins` inside it. There is no need to uninstall first.

Disable, enable or uninstall:

```bash
claude plugin disable model-router@claude-code-mods
```

```bash
claude plugin enable model-router@claude-code-mods
```

```bash
claude plugin uninstall model-router@claude-code-mods
```

Remove the marketplace itself:

```bash
claude plugin marketplace remove claude-code-mods
```

Without the terminal commands:

- **Inside a CLI session:** open `/plugin`, choose the mod on the **Installed** tab, then **Update now**, **Disable plugin** or **Uninstall**.
- **Desktop app:** **+**, **Plugins**, **Manage plugins** to enable, disable or uninstall.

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

## Safety and limitations

- session-cleaner can delete sessions, which **cannot be undone**. worktree-cleaner deletes directories, **including git-ignored files** such as a local `.env`. Both show a preview and wait for confirmation. Read each mod's README first.
- model-router changes which model answers, which affects cost and quality. Switching models drops the prompt cache.
- Mods run with your permissions. Read the source before installing any mod, including these.
- session-cleaner and worktree-cleaner use the Desktop app's session tools, so they do not work in the CLI, in cloud sessions or in non-interactive (`-p`) runs.

## Verification status

Checked:

- Automated tests (`claude plugin test`) cover all three mods.
- model-router 1.1.0 was installed from this GitHub marketplace and has been used in the Desktop app.
- The model-router's activation dialogs, escalation approval, decline and `/clear` were tried by hand in a terminal with Claude Code 2.1.345.
- Updating was tested with Claude Code 2.1.345: an installed model-router went from `1.0.0` to `1.1.0` with `marketplace update` followed by `plugin update`, without reinstalling. `plugin update` on its own still reported `1.0.0` as the latest. That test used a copy of this repository served over git HTTP on the same machine.

**Not** verified:

- Installing through the Desktop app's plugin menus, and updating from Desktop.
- Updating an installation made from this GitHub repository, automatic updates and `uninstall`.
- Loading the new version in a restarted session after the update test above.
- The model-router's Desktop footer toggle and dialogs, item by item, and anything involving Fable.

## Manual download (optional)

Installing from the marketplace is the normal way and the only one that updates. Each [release](https://github.com/amirbena/claude-code-mods/releases) also has a ZIP per mod. Download it, then from your **terminal**, in the folder that holds it, load it for one session:

```bash
claude --plugin-dir model-router--v1.1.3.zip
```

A mod loaded this way is not installed: pass the option each time, and download a newer ZIP to update. Do not also keep the same mod installed, or both copies run. Loading these ZIPs was checked with Claude Code 2.1.345 in the CLI, not in Desktop. GitHub's own "Source code" archives hold the whole repository and are not these files.

## Versions and releases

Each mod is versioned on its own; the table at the top shows the current versions, and they are updated by the release workflow. The `v<version>` releases number the marketplace as a whole and are separate from mod versions. See [how releases are made](CONTRIBUTING.md#releases).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI coding agents follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)
