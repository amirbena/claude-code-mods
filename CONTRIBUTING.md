# Contributing

## Structure

```text
.claude-plugin/marketplace.json   the marketplace listing
plugins/<name>/                   one mod
  .claude-plugin/plugin.json      name, version, description, author, license
  hooks/hooks.json                points to the hooks module
  hooks/register.tsx              the mod
  types/index.d.ts                state contract
  tests/*.test.tsx                tests
  README.md
```

## Local development

Load a mod from its folder:

```bash
claude --plugin-dir plugins/<name>
```

If you have the same mod installed, disable it first so it does not run twice. Loading a mod writes generated types into `.claude-plugin/types/`, which git ignores.

## Creating and registering a mod

1. Create `plugins/<name>/` with the files above. Use a lowercase, hyphenated name and start at version `0.1.0`.
2. Add `{ "name": "<name>", "source": "./plugins/<name>" }` to `.claude-plugin/marketplace.json`.
3. Add tests and a README with the install line, safety notes and limitations.
4. Add a row to the table in the root README.

## Versioning

Each mod is versioned on its own with semantic versioning in its `plugin.json`: patch for fixes, minor for features, major for breaking changes (before 1.0, a breaking change may be a minor). Users receive a change through `claude plugin update` only when the version changes. Do not repeat versions in the marketplace file.

## Branches, commits and pull requests

- Branch names: `feature/<topic>`, `fix/<topic>`, `docs/<topic>`.
- Commits are focused and say why, for example `model-router: ask before going above the baseline`.
- A pull request targets `main` and states what changed, how it was verified, and what was not verified.

## Required validation

Run all of these before opening a pull request:

```bash
claude plugin validate .
```

```bash
for mod in plugins/*; do claude plugin test "$mod"; done
```

Then try the changed behaviour by hand on each surface you claim to support, or say in the pull request that you did not.

## Security and privacy

- Review every file and the diff before committing. No credentials, tokens, personal or machine-specific paths, session data, transcripts, runtime state or private repository references. Use generic examples such as `/repo`.
- Destructive operations follow the rules in [AGENTS.md](AGENTS.md#security-and-destructive-operations).
- Report a security problem privately through GitHub rather than in a public issue.
