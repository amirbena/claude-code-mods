# Engineering instructions for AI coding agents

This file is the single source of truth for working in this repository. Process details for contributors are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Architecture

- `.claude-plugin/marketplace.json` lists the mods.
- `plugins/<name>/` is one self-contained mod: `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.tsx`, `types/index.d.ts`, `tests/`, `README.md`.
- Mods are independent. No shared code, no imports across mod folders, no assumption that another mod is installed.

## Mod architecture policy

Read [policies/mod-architecture.md](policies/mod-architecture.md) and follow it before creating, modifying or refactoring a mod. It is mandatory and authoritative for mod architecture and code organization; every other rule in this file still applies.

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
- Each mod has its own semantic version in its `plugin.json`, set only by the release workflow (see [Versioning and releases](#versioning-and-releases)). Do not set versions in the marketplace file.

## Git workflow

### Branches

- Never implement, commit or push directly on `main`.
- Check the current branch and working tree before changing anything, and never overwrite unrelated changes you find there.
- Start a new task from the latest `main`. Continue existing work in its existing branch and pull request.
- Before implementing, decide what the change really is and pick the branch type from it. Never pick a prefix arbitrarily or after a tool name such as `claude/` or `codex/`. If the work turns out to be of another type, move it to a correctly named branch.
- Name branches `<type>/<short-description>`, descriptive, in lowercase kebab-case.

### Versioning and releases

Releases are made by the release workflow on `main`, at two scopes:

| Scope | Tag | Release title | ZIP assets |
| --- | --- | --- | --- |
| One plugin | `<plugin>--v<version>` | `<plugin> v<version>` | that plugin |
| Marketplace | `v<version>` | `v<version>` | every registered plugin |

- The registered plugins are read from `marketplace.json`. Never hardcode them.
- A run that releases only some of them makes plugin releases only. A run that releases all of them also makes a marketplace release, with the highest of their bumps. Plugin versions and tags stay independent.
- The marketplace version starts at `1.0.0` and lives only in its tags.
- Every ZIP is `<plugin>--v<version>.zip`, built from the tagged commit, with the plugin folder as its root and without tests, caches or credentials. It is an extra download; native marketplace installation and updates must keep working without it.
- Write versions as `v1.2.0` in tags, titles and the README, and as `1.2.0` in `plugin.json`.
- Never rename or delete a tag or release.

The branch type decides the version bump:

| Branch prefix | For | Version bump |
| --- | --- | --- |
| `feature/` | a new user-facing capability, or a meaningful extension of existing functionality | minor |
| `fix/` | bug fixes, and improving, simplifying or refining existing UI, interactions or behaviour without a new capability | patch |
| `breaking/` | any change that breaks existing behaviour, options or state | major |
| `refactor/` | restructuring code without new functionality | patch, if distributable files change |
| `docs/` | documentation only | none |
| `test/` | tests only | none |
| `chore/` | maintenance | patch, only if distributable files change |

- Classify a change by its functional impact, not the size of its implementation. This table is the canonical definition of the branch types.

| Change | Branch type |
| --- | --- |
| Adding support for a new model | `feature/` |
| Introducing a new plugin capability | `feature/` |
| Simplifying an existing footer or status display | `fix/` |
| Improving an existing confirmation dialog | `fix/` |
| Correcting existing routing behaviour | `fix/` |
| Restructuring internal code and adding JSDoc | `refactor/` |

- Breaking changes, meaning anything backward-incompatible, must use `breaking/`.
- Each plugin starts at `1.0.0` and has its own version. Only affected plugins are bumped.
- A plugin is affected when its distributable files change: anything under `plugins/<name>/` except `README.md`, `CHANGELOG.md`, `tsconfig.json`, `docs/` and `tests/`. Documentation, tests and repository infrastructure alone release nothing.
- Versions are managed exclusively by the release workflow on `main`. Never change a plugin version on a development branch, in `plugin.json` or in the README. A new plugin is created at `1.0.0`.
- The release commit that workflow makes is the only direct push to `main`.

### Commits and pull requests

- Keep commits focused and meaningful, and review the changes before committing and publishing them.
- Every change reaches `main` through a pull request.
- Run the relevant validation and report results and limitations accurately.
- Never force-push, merge automatically or bypass branch protection without explicit maintainer approval.
- Prefer squash merging.
- Write pull request descriptions for people: short and natural, following the [template](.github/PULL_REQUEST_TEMPLATE.md), not a generated report.

## Style

Prefer simple, focused implementations over abstractions. Add no dependencies, CI, release automation or unrelated refactoring without being asked.
