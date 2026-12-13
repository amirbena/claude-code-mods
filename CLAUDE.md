@AGENTS.md

[AGENTS.md](AGENTS.md) holds the primary instructions for this repository. Only Claude Code-specific guidance belongs here.

- Load the `plugin-authoring` skill before changing a hooks module; it provides the current API types and examples.
- `claude` on your `PATH` and the Desktop app can be different builds. Check `claude --version` before treating a test failure as a bug. In a session, `$CLAUDE_CODE_EXECPATH` is the running build.
- Do not edit a mod in an installed plugin cache; edit `plugins/<name>/`.
