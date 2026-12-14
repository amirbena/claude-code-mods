import type { EngineInterface, Register } from 'claude-code'

import { readView, updateView } from '../state/view'
import { pane } from '../ui/pane'
import { confirm } from './confirm'
import { scan } from './scan'

const PANE = 'worktree-cleaner'

async function open($: EngineInterface) {
  await $.ui.open({ id: PANE, title: 'Clean worktrees' })
  await scan($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'clean-worktrees',
      description: 'Remove unused Claude Code git worktrees (preview first)',
    })
    return next(e)
  })

  on('command.run', { command: 'clean-worktrees' }, async $ => {
    await open($)
    return { text: 'Clean worktrees pane opened.' }
  })

  // The line under the prompt, shared with other mods: draw, then pass it on.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" gap={1}>
        <Button key="clean-worktrees" plain label="🌳 Clean worktrees" onPress={() => open($)} />
        {await next(e)}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
    pane($.ui.resolve(e), await readView($), {
      onReview: () => updateView($, was => ({ ...was, phase: 'confirm' })),
      onConfirm: () => confirm($),
      onCancel: () => updateView($, was => ({ ...was, phase: 'preview' })),
      onRescan: () => scan($),
    }),
  )
}
