# Contributing

Thanks for helping out. Bug reports, ideas, documentation fixes and new mods are all welcome.

## Reporting a bug or suggesting something

[Open an issue](https://github.com/amirbena/claude-code-mods/issues/new/choose) and pick the bug report or feature request form. If neither fits, a blank issue is fine. Remove anything private from logs and screenshots first.

## Sending a change

1. Fork the repository (or branch, if you have write access) from the latest `main`.
2. Name the branch `feature/…`, `fix/…`, `docs/…`, `refactor/…`, `test/…` or `chore/…`, in lowercase kebab-case.
3. Make your change in focused commits.
4. Run the checks below.
5. Open a pull request against `main` and say what changed, why, and how you tested it. If you could not try something, just say so.

If you use an AI coding agent, point it at [AGENTS.md](AGENTS.md), which holds the full engineering and safety rules.

## Repository layout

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

## Checks

```bash
claude plugin validate .
```

```bash
for mod in plugins/*; do claude plugin test "$mod"; done
```

Then try the changed behaviour by hand where you can.

## Security and privacy

- Do not commit credentials, personal paths, session data, transcripts or private repository references. Use generic examples such as `/repo`.
- Changes to anything that deletes or archives must keep the [safety rules](AGENTS.md#security-and-destructive-operations).
- Please report security problems privately through GitHub rather than in a public issue.
