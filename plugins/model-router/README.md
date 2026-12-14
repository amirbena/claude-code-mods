# model-router

Sends each task to Haiku, Sonnet, Opus or Fable according to how much reasoning it needs, without going above a ceiling you approve.

```text
/plugin install model-router --marketplace amirbena/claude-code-mods
```

## Use

The router is **off** at the start of every session, including after `/clear` and resume. Turn it on with `/route on` or the toggle under the prompt (Desktop). Both show the same two dialogs:

1. **Enable Model Router?** with **Enable** and **Cancel**.
2. The highest model the router may use without asking, based on the model the session is on:

| Session model | Choices |
| --- | --- |
| Haiku | Stay on Haiku, or Upgrade to Sonnet |
| Sonnet | Stay on Sonnet, or Upgrade to Opus |
| Opus | Stay on Opus, or Upgrade to Fable (only where Fable is available) |
| Fable | none: enabled directly, with Fable as the ceiling |
| Not identified | pick Haiku, Sonnet, Opus or Fable (where available) yourself |

Cancelling or dismissing either dialog leaves the router off. On Opus without Fable there is nothing to choose, so only the first dialog appears.

`/route on` and `/route off` answer with a one-line confirmation.

## Status

Once the router is on, the footer (Desktop) shows the model transition beside the toggle, and the status line (terminal) shows `on · <transition>`:

| Shown | Meaning |
| --- | --- |
| `Sonnet → Haiku ↓` | the latest request used a cheaper model than the one before |
| `Sonnet → Opus ↑` | it used a stronger model |
| `Sonnet` | unchanged |

The comparison is between models that actually ran in the main chat, one message of yours at a time; the first is compared with the session's selected model. A declined or blocked switch is not shown. Off, the footer is just the toggle and the status line says `off`.

`/route status` (or `/route`) has the details: the approved ceiling and the one you started with, the model last used, the task's classification, whether cache protection blocked a downgrade, and the configured models.

## Routing

The hierarchy is Haiku < Sonnet < Opus < Fable, and the cheapest suitable model is preferred.

| Task | Model |
| --- | --- |
| Trivial, mechanical, deterministic and low-risk | Haiku |
| Normal engineering: implementation, debugging, review, follow-ups | Sonnet |
| Genuinely complex: architectural decisions, difficult debugging, cross-cutting changes | Opus |
| Exceptional, beyond what Opus is meant for (only where Fable is available) | Fable |

A long prompt, technical terms or several files do not make a task harder.

## Approval

The router keeps two things apart: the **approved ceiling** for this session, and the model **last used**.

- Anything at or below the ceiling is chosen automatically, including downgrades and the way back up.
- Anything above it opens a native dialog naming the model and why. Only **Approve** allows it.
- Approving raises the ceiling for the **rest of the session**: later tasks, follow-ups and routed subagents reuse it, and using a cheaper model does not lower it.
- Declining, dismissing, typing something else, or having nobody to ask keeps the ceiling where it is. The same upgrade, or a higher one, is not asked again for that task; a new task may ask.
- Turning the router off, `/clear`, resume and a new session forget every approval. Nothing is stored across sessions.

A task that cannot be classified runs on the model you chose when enabling, not on a ceiling raised later.

## Fable

Fable is offered only if the session is already on it, or if the organization allows it, `/model` lists it and a one-off test call is answered when you enable the router. Otherwise the router works with Haiku, Sonnet and Opus.

**Current limitation:** on the account used for testing, that call was refused with a rate-limit error (HTTP 429), so Fable was not offered. Everything involving Fable is covered by automated tests only and has not been seen working for real. A temporary rate limit at the moment of enabling also hides Fable until the router is turned off and on again.

## Behaviour

- One Haiku classifier call per prompt and per routed subagent. Unsure means the higher of simple/normal, and normal rather than hard. Classification can vary for borderline tasks.
- A failed classification never picks Haiku over your chosen model.
- Cache protection: the chat is not downgraded below what it would otherwise run on once it exceeds `downgradeMaxTokens` (default 60,000). `/route status` shows "Downgrade blocked (cache)".
- Cache protection does not keep a chat **above** the ceiling: if the session model is Opus and the ceiling is Sonnet, the router switches to Sonnet even in a long chat, at the cost of one cache rebuild.
- A model you name on a subagent is kept, even if it is above the ceiling. Forks and custom agent types are not routed.
- The native model selector is not changed.

## Options

`simpleModel` (`haiku`), `normalModel` (`sonnet`), `hardModel` (`opus`), `exceptionalModel` (`fable`), `downgradeMaxTokens` (`60000`). A configured model above the ceiling, or one whose family cannot be recognized, needs approval too.

## Limitations

- Classification is a heuristic and can be wrong.
- If a request's model family cannot be recognized, the router leaves it as it is.
- The classifier sends the first 4,000 characters of the prompt to Haiku on your account.
- A very long chat may not fit a smaller model's context window when the router brings it down to the ceiling.
- The footer toggle needs Claude Code 2.1.345 or later. On 2.1.332 use `/route`.
- Verified by hand in a terminal with Claude Code 2.1.345: the activation dialogs, escalation approval, decline and `/clear`. The Desktop footer toggle and Desktop dialogs are covered by automated tests only.
