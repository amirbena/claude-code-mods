# model-router

Sends each task to Haiku, Sonnet or Opus according to how much reasoning it needs, without going above a baseline you choose.

```text
/plugin install model-router --marketplace amirbena/claude-code-mods
```

## Use

The router is **off** at the start of every session, including after `/clear` and resume. Turn it on with `/route on` or the toggle under the prompt (Desktop), then pick a baseline:

| Baseline | Clearly trivial | Normal | Exceptionally hard |
| --- | --- | --- | --- |
| Sonnet (balanced) | Haiku | Sonnet | Opus, **only if you approve** |
| Opus (quality first) | Haiku | Sonnet | Opus |

`/route off` turns it off; `/route` shows the status. To change the baseline, turn the router off and on again.

## Approval

- Going above the baseline opens a native dialog. Only **Approve** allows it. Declining, dismissing, typing something else, or having nobody to ask (`claude -p`) keeps the task on the baseline.
- One answer covers the task, its follow-ups ("fix it", "continue") and its subagents. A newly classified task asks again.
- Returning to the baseline after a downgrade never asks.

## Behaviour

- One Haiku classifier call per prompt and per routed subagent. Unsure means the higher of simple/normal, and normal rather than hard.
- A failed classification never picks Haiku. With no known task it uses the baseline.
- Cache protection: the chat is not downgraded below what it would otherwise run on once it exceeds `downgradeMaxTokens` (default 60,000). The status shows "downgrade blocked (cache)".
- Cache protection does not keep a chat **above** the baseline: if the session model is Opus and the baseline is Sonnet, the router switches to Sonnet even in a long chat, at the cost of one cache rebuild.
- A model you name on a subagent is kept, even if it is above the baseline. Forks and custom agent types are not routed.

## Options

`simpleModel` (`haiku`), `normalModel` (`sonnet`), `hardModel` (`opus`), `downgradeMaxTokens` (`60000`). A configured model above the baseline, or one whose family cannot be recognized, needs approval too.

## Limitations

- Classification is a heuristic and can be wrong.
- If the session model's family cannot be recognized, the router leaves it as it is.
- The classifier sends the first 4,000 characters of the prompt to Haiku on your account.
- A very long chat may not fit a smaller model's context window when the router brings it down to the baseline.
- The footer toggle needs Claude Code 2.1.345 or later.
- The baseline and approval dialogs are covered by automated tests but not yet verified by hand.
