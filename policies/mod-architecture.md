# Mod architecture policy

This policy is mandatory. Read it before creating, modifying or refactoring a mod. It governs how code inside `plugins/<name>/` is organized; [AGENTS.md](../AGENTS.md) remains the entry point for everything else, including safety and releases.

It applies to new mods and to any code you add or move. Do not restructure an existing mod as a side effect of an unrelated change.

## Layout

```text
plugins/<name>/
├── .claude-plugin/plugin.json
├── hooks/
│   ├── hooks.json          names register.tsx
│   └── register.tsx        entry point: registers hooks and orchestrates
├── logic/                  behaviour, domain rules, decisions
├── services/               the outside world: tools, files, Git, processes, clock
├── state/                  atoms, state access, lifecycle
├── ui/                     rendering, components, dialogs, panes, status
├── types/index.d.ts        state contract and shared types
├── constants/              defaults, limits, identifiers, fixed configuration
├── utils/                  pure helpers with no domain knowledge
├── tests/
├── README.md
└── tsconfig.json
```

This is a reference, not a checklist:

- Create a directory only when it has real content. No empty directories or placeholder files.
- Split a file when it holds more than one responsibility, not to reach a line count. A small mod may be `register.tsx` alone.
- A type or constant used by one module stays in that module.
- No wrappers, abstraction layers or barrel files that add nothing but indirection.

A representative mod that needs splitting:

```text
plugins/branch-cleaner/
├── hooks/register.tsx      command, pane and tool.call hooks
├── hooks/scan.ts           scan and confirm workflow
├── logic/eligibility.ts    which branches may be removed, and why not
├── services/git.ts         fixed-argument Git calls
├── state/view.ts           the view atom and its accessors
├── ui/pane.tsx             the pane
└── types/index.d.ts
```

## Responsibilities

| Directory | Holds | Does not hold |
| --- | --- | --- |
| `hooks/` | `on(...)` registrations and the workflows that connect the other directories | domain rules, parsing, drawn trees beyond a few lines |
| `logic/` | what is allowed, eligible or chosen, and why | drawing; direct tool, file or process calls |
| `services/` | one module per external system: the calls, the parsing of their output, typed values, loud failures | decisions about what to do with the result |
| `state/` | state references, atoms and the functions that read and write them | rules and drawing |
| `ui/` | element trees, dialogs and status text built from the values given | tool, file or process calls; state access |

`tests/` holds behaviour, safety and regression tests. A safety rule that moves keeps its test.

## Dependencies

| Module | May import from |
| --- | --- |
| `hooks/` | any directory below, and other modules in `hooks/` |
| `logic/` | `services/`, `types/`, `constants/`, `utils/` |
| `ui/` | pure functions in `logic/`, `types/`, `constants/`, `utils/` |
| `services/`, `state/` | `types/`, `constants/`, `utils/` |
| `types/`, `constants/` | `types/`, `constants/` |
| `utils/` | `types/`, `constants/`, `utils/` |

- A module may also import from its own directory and from `claude-code`.
- Nothing imports from `hooks/` except `hooks/`.
- `logic/` never depends on `ui/`.
- No circular imports. The engine loads them without complaint, so check this in review.
- A mod is self-contained: no imports from another mod or from outside its folder, no shared runtime library, no assumption that another mod is installed.

`ui/` does not receive `$` to draw. The hook passes it the element table, the values and the handlers:

```tsx
// hooks/register.tsx
on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
  pane($.ui.resolve(e), await readView($), { onRescan: () => scan($) }),
)
```

On a shared surface such as `PromptHint`, the hook also passes the result of `await next(e)`, and the UI function keeps it in its tree so other mods still draw.

The one exception is a dialog or status function, which may take `$` for `$.ui.*` calls only.

## Runtime constraints

The Mods runtime reads a module's source before loading it, so some ordinary TypeScript restructuring does not load. These rules were checked against Claude Code 2.1.332 and 2.1.345. The installed build's types and `claude plugin validate` are the authority: check them again when the build changes.

**Verified in a live Desktop session** (2.1.345):

- Imported functions draw a footer control and a pane from the element table, values and callbacks the hook passes, without `$`.
- Buttons drawn this way run their callbacks. In the pane, a write through a `state/` accessor redrew it.
- Controls from other installed mods kept drawing when the footer included `next(e)`.

The CLI, dialog and status functions, and the loading rules below have not been exercised in a live session; the loading rules come from `validate` and `test`.

**`$`**

- Spell every call `$.noun.method(...)`.
- Pass `$` only to a top-level `function` declaration, imported by name. An imported arrow function or function expression that takes `$` is rejected.
- Do not call such a function through a namespace import (`import * as git`), pass a noun such as `$.clock`, or store, spread or return `$`.

**State**

- An atom, its literal `{ plugin, key }` reference and every `read` or `update` of it live in the same file. A reference or atom imported from another file is rejected.
- A `state/` module therefore exports functions, not atoms:

```ts
const view = atom({ plugin: 'branch-cleaner', key: 'view' } as const, EMPTY_VIEW)

export function readView($: EngineInterface) {
  return read($, view)
}
```

**Names the engine reads from source**

- Command, tool and agent names and hook matcher values are string literals, or a `const` in the same file as the registration. An imported constant may load, but `validate` can no longer tell what is registered or hooked.

**Modules**

- `hooks/hooks.json` names one entry module, `register.tsx`. Registration may be split into functions in other files that take `on`.
- Import only the mod's own files and `claude-code`, with static `import` declarations. No `import()`, Node or DOM APIs.
- `types/index.d.ts` is the state contract named in `plugin.json`. Keep it there and self-contained, and import from it with `import type`.

If the runtime does not allow a split, keep that code where it loads and extract only the pure parts. Do not work around the restriction.

## Naming

| Item | Convention | Example |
| --- | --- | --- |
| Files and directories | kebab-case; directories as listed above | `squash-merge.ts` |
| Functions | camelCase, starting with a verb | `listSessions` |
| Booleans and predicates | `is`, `has` or `can` prefix | `hasWorktree` |
| Types | PascalCase, no prefix or suffix for the kind | `Session` |
| Constants | UPPER_SNAKE_CASE, with the unit where there is one | `TIMEOUT_MS` |
| Atoms and state keys | camelCase | `pendingDelete` |
| Commands and mod names | kebab-case | `clean-sessions` |
| Tests | `<subject>.test.ts` or `.test.tsx` | `eligibility.test.ts` |

Name a module after what it does (`eligibility.ts`), not its kind (`helpers.ts`). Name a value that carries meaning, such as a limit, timeout or offset; leave self-explanatory literals in place.

## Code

- Prefer explicit types to `any` wherever the SDK types allow it. Narrow untrusted tool and process output before using it.
- Give every important function a short JSDoc: hook workflows, rules that decide what is allowed or chosen, calls that change something outside the mod, and anything destructive. Trivial helpers need none.
- Say what the code does not show: the contract, lifecycle or safety invariant, such as why a check runs twice. One to three lines, not a restatement of the name.
- Keep every existing security protection and destructive-operation safeguard from [AGENTS.md](../AGENTS.md#security-and-destructive-operations). Moving code must not change the order of checks, what fails closed or what needs confirmation.

```ts
/** Why a session may not be touched, or null when it may. An unknown state blocks it. */
function blocker(session: Session, rows: Session[]): string | null {
```

## Refactoring

A structural refactor changes no behaviour. Preserve the entry point, command names, state keys and shapes, UI text, options and packaging. Before opening the pull request:

```bash
claude plugin validate plugins/<name>
```

```bash
claude plugin test plugins/<name>
```

In the `validate` report, compare the hooks, calls and state keys before and after; they should not change. Runtime files in any directory except `tests/` and `docs/` ship in the release ZIP.
