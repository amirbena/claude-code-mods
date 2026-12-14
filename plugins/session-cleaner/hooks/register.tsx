import type { EngineInterface, Register } from 'claude-code'

import { DEFAULT_CHOICE } from '../constants/sessions'
import { judgeDelete } from '../logic/delete-guard'
import type { DeleteRequest } from '../logic/delete-guard'
import { readPendingDelete, readView, setPendingDelete, updateView } from '../state/view'
import { pane } from '../ui/pane'
import { confirm } from './confirm'
import { scan } from './scan'

const PANE = 'session-cleaner'

/** The one way in, for the command and the footer button alike. */
async function open($: EngineInterface) {
  await $.ui.open({ id: PANE, title: 'Clean sessions' })
  await scan($, DEFAULT_CHOICE)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'clean-sessions',
      description: 'Archive or delete inactive sessions (Claude Desktop)',
    })
    return next(e)
  })

  on('command.run', { command: 'clean-sessions' }, async $ => {
    await open($)
    return { text: 'Clean sessions pane opened.' }
  })

  // The line under the prompt, shared with other mods: draw, then pass it on.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" gap={1}>
        <Button key="clean-sessions" plain label="🧹 Clean sessions" onPress={() => open($)} />
        {await next(e)}
      </Box>
    )
  })

  // The model makes the delete call, so the app shows its approval card. Hold
  // that call to the confirmed list. It fails closed only before `next`: once
  // the call has run, a deny could no longer stop it.
  on('tool.call', { tool: 'mcp__ccd_session_mgmt__delete_session' as any }, async ($, e, next) => {
    const verdict = judgeDelete(await readPendingDelete($), e as unknown as DeleteRequest)
    if (verdict === 'unrelated') return next(e)
    if (verdict === 'refused')
      return { deny: 'session-cleaner: only the confirmed sessions, without force.' }
    await setPendingDelete($, [])
    return next(e)
  }).catch(($, e, next) =>
    next.called ? next(e) : { deny: 'session-cleaner: could not check this delete.' },
  )

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
    pane($.ui.resolve(e), await readView($), {
      onDays: days => scan($, { days }),
      onMode: mode => updateView($, was => ({ ...was, mode })),
      onReview: () => updateView($, was => ({ ...was, phase: 'confirm' })),
      onConfirm: () => confirm($),
      onCancel: () => updateView($, was => ({ ...was, phase: 'preview' })),
      onRescan: () => scan($),
    }),
  )
}
