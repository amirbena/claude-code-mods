# Engineering instructions for AI coding agents

This file is the single source of truth for working in this repository. Process details for contributors are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Architecture

- `.claude-plugin/marketplace.json` lists the mods.
- `plugins/<name>/` is one self-contained mod: `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.tsx`, `types/index.d.ts`, `tests/`, `README.md`.
- Mods are independent. No shared code, no imports across mod folders, no assumption that another mod is installed.

## Mods API

- Use only the official Claude Code Mods API (`claude-code` types). Check the types of the installed build instead of relying on memory.
- A hooks module has no Node or DOM; everything outside goes through `$`.
- `$` is spelled `$.noun.method(...)` at the call site and passed only to top-level functions.
- Hooks on shared surfaces (such as `PromptHint`) must keep `await next(e)` in their tree so other mods still draw.

## Commands

```bash
claude plugin validate .
```

```bash
claude plugin test plugins/<name>
```

```bash
claude --plugin-dir plugins/<name>
```

## Security and destructive operations

- Anything that deletes, archives or removes must preview first, require explicit confirmation, re-check eligibility at confirmation, and fail closed when a check cannot run.
- Never weaken an existing protection. Never use `git worktree remove --force` or delete branches.
- Run processes with a fixed argument list, never a shell string.
- A dialog answer counts as consent only when it matches the expected label exactly.
- Never escalate the model-router above the approved baseline without approval.
- This repository is public: no credentials, personal paths, session data, transcripts, runtime state or private repository references.

## Compatibility

State for every feature whether it works in Desktop, the CLI, or both. Where a host lacks an API, show a clear message and do nothing destructive. Never claim a surface is verified unless it was exercised there.

## Documentation and versioning

- Professional English. Update the mod's README, and the root README table, with any behaviour change.
- Each mod has its own semantic version in its `plugin.json`. Bump it with every released change; do not set versions in the marketplace file.

## Git

Branch from `main` as `feature/`, `fix/` or `docs/`, make focused commits, open a pull request, and do not merge it yourself.

## Style

Prefer simple, focused implementations over abstractions. Add no dependencies, CI, release automation or unrelated refactoring without being asked.
