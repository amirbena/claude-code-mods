# Contributing

Thanks for helping out. Bug reports, ideas, documentation fixes and new mods are all welcome.

## Reporting a bug or suggesting something

[Open an issue](https://github.com/amirbena/claude-code-mods/issues/new/choose) and pick the bug report or feature request form. If neither fits, a blank issue is fine. Remove anything private from logs and screenshots first.

## Sending a change

1. Fork the repository (or branch, if you have write access) from the latest `main`.
2. Name the branch after what the change is (see [Versioning](#versioning)), in lowercase kebab-case, for example `fix/empty-preview`.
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

How the code inside a mod is organized is set by the mandatory [mod architecture policy](policies/mod-architecture.md).

## Local development

Load a mod from its folder:

```bash
claude --plugin-dir plugins/<name>
```

If you have the same mod installed, disable it first so it does not run twice. Loading a mod writes generated types into `.claude-plugin/types/`, which git ignores.

## Creating and registering a mod

1. Create `plugins/<name>/` with the files above. Use a lowercase, hyphenated name and start at version `1.0.0`.
2. Add `{ "name": "<name>", "source": "./plugins/<name>" }` to `.claude-plugin/marketplace.json`.
3. Add tests and a README with the install line, safety notes and limitations.
4. Add a row to the table in the root README.

## Versioning

Your branch name decides the next version, so choose it by what the change is:

| Branch | Use it for | Version |
| --- | --- | --- |
| `feature/` | a new or meaningfully extended capability | minor |
| `fix/` | a bug fix, or a refinement of existing UI or behaviour | patch |
| `breaking/` | a change that breaks what people rely on | major |
| `refactor/`, `chore/` | restructuring, maintenance | patch if a mod's shipped files change |
| `docs/`, `test/` | documentation or tests only | none |

In the README table a version is written `v1.2.0`; in `plugin.json` it is `1.2.0`. Do not edit version numbers: each mod has its own, and they are set automatically after your pull request is merged. Changes to docs, tests or repository tooling alone release nothing. The full rules are in [AGENTS.md](AGENTS.md#versioning-and-releases).

## Releases

This section is for maintainers. After a pull request is squash-merged, [release.yml](.github/workflows/release.yml) looks at what each mod has changed since its last `<name>--v<version>` tag, reads the source branch of the pull requests involved, and then:

1. sets the new version in `plugin.json`, the README table and any `<name>--v<version>.zip` file name in the README,
2. pushes one `chore(release): …` commit with an annotated tag per released mod, plus a `v<version>` tag for a marketplace release,
3. publishes a GitHub Release for each tag,
4. builds the ZIP files from the tagged commits and uploads them.

### Plugin and marketplace releases

A mod's release is tagged `<name>--v<version>`, titled `<name> v<version>` and carries `<name>--v<version>.zip`.

When one run releases every mod in `marketplace.json`, it also makes a marketplace release, tagged and titled `v<version>`, with one ZIP per mod. Its bump is the highest among the mods (minor if all of them are new). Mods released in separate runs do not add up to one: if only some change in a run, only those are released.

The marketplace version has no file; its tags hold it. The first run that finds no `v<version>` tag creates `v1.0.0` from the mods as they are then.

### ZIP files

Each ZIP holds one mod's folder as committed at the tag: manifest, runtime files, resources and documentation, plus the repository `LICENSE`. Tests, `tsconfig.json`, caches, generated types and files that look like credentials are left out; the list is at the top of [release.py](scripts/release.py).

The marketplace needs no publishing step: `marketplace.json` points at each mod's folder on `main` and holds no version, so Claude Code reads the new version from `plugin.json` once the release commit is pushed. The tag name is the one [Claude Code uses](https://code.claude.com/docs/en/plugin-dependencies) for plugin releases.

Between a merge and its release commit, `main` has new code under the old version. Existing users are not offered it until the version changes, so a failed release delays their update; a new install in that window already gets the new code.

A mod with no tag yet is released as `1.0.0`. Merges that arrive while a release is running are released together, with the highest bump among them.

### One-time setup

The `main` ruleset requires pull requests, so the workflow needs permission to push its release commit. The built-in `GITHUB_TOKEN` cannot be granted that; a deploy key for this repository can.

1. Create a key pair without a passphrase: `ssh-keygen -t ed25519 -N "" -f release-key`.
2. **Settings → Deploy keys**: add `release-key.pub` with **Allow write access**.
3. **Settings → Secrets and variables → Actions**: add the contents of `release-key` as the secret `RELEASE_DEPLOY_KEY`.
4. **Settings → Rules → Rulesets → main → Bypass list**: add **Deploy keys**, and keep the existing entries.
5. Delete both key files.

The bypass applies to every deploy key with write access, so do not add others. The key is what pushes the version commit and the tags. Apart from it, the workflow token needs only `contents: write` (GitHub Releases) and `pull-requests: read`; the workflow declares both, so the repository's default workflow permissions can stay read-only.

### When a release fails

Versions and tags are pushed all or nothing, so a failed run leaves no partial version. GitHub Releases and ZIPs come after the push and can be left incomplete. Fix the cause and re-run the workflow; it never bumps the same change twice, and it publishes any release and uploads any ZIP that is still missing, including for older tags. A ZIP that is already there is left alone.

ZIPs are uploaded after a release is published, so GitHub's immutable releases setting must stay off.

The workflow never guesses. If a shipped change has no merged pull request, or comes from a branch without a known type, every release stops. To unblock it, a maintainer chooses the version by hand: set it in `plugin.json` and the README, merge that, and tag the merged commit with `git tag -a <name>--v<version>`. This is the only exception to the rule against manual versions; CI will flag the pull request, so it needs a maintainer's bypass.

### Checking locally

```bash
python3 -m unittest discover -s scripts
```

```bash
python3 scripts/release.py check --branch "$(git branch --show-current)"
```

`check` compares your commits with `origin/main`. CI runs the same two commands on every pull request and needs no Claude installation or credentials.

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
