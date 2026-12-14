import type { ElementTable } from 'claude-code'

import type { View } from '../types'

type Elements = Pick<ElementTable, 'Box' | 'Button' | 'Text'>

type Handlers = {
  onReview: () => unknown
  onConfirm: () => unknown
  onCancel: () => unknown
  onRescan: () => unknown
}

export function pane({ Box, Button, Text }: Elements, view: View, handlers: Handlers) {
  if (view.phase === 'busy') return <Text dimColor>Scanning…</Text>

  // A failed scan shows the error and a retry, never "0 removable, 0 protected".
  if (view.isFailed)
    return (
      <Box flexDirection="column" gap={1}>
        <Text>{view.note}</Text>
        <Button key="retry" label="Retry" onPress={handlers.onRescan} />
      </Box>
    )

  if (view.phase === 'confirm')
    return (
      <Box flexDirection="column" gap={1}>
        <Text bold>Remove these {view.removable.length} worktrees?</Text>
        <Box flexDirection="column">
          {view.removable.map(entry => (
            <Text>{entry.path}</Text>
          ))}
        </Box>
        <Text>Branches are kept. Git refuses anything that has changed since the preview.</Text>
        <Box gap={1}>
          <Button key="confirm" label="Confirm remove" onPress={handlers.onConfirm} />
          <Button key="cancel" label="Cancel" onPress={handlers.onCancel} />
        </Box>
      </Box>
    )

  return (
    <Box flexDirection="column" gap={1}>
      {view.note !== '' && <Text>{view.note}</Text>}
      <Box flexDirection="column">
        <Text bold>{view.removable.length} removable</Text>
        {view.removable.map(entry => (
          <Text>
            {entry.label} <Text dimColor>{entry.path}</Text>
          </Text>
        ))}
      </Box>
      <Box flexDirection="column">
        <Text bold>{view.protectedRows.length} protected</Text>
        {view.protectedRows.map(entry => (
          <Text>
            {entry.label} <Text dimColor>· {entry.detail}</Text>
          </Text>
        ))}
      </Box>
      <Box gap={1}>
        {view.removable.length > 0 && (
          <Button key="act" label={`Remove ${view.removable.length}…`} onPress={handlers.onReview} />
        )}
        <Button key="rescan" label="Rescan" onPress={handlers.onRescan} />
      </Box>
    </Box>
  )
}
