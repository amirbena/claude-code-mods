import type { ElementTable } from 'claude-code'

import { BATCH_SIZE, DAY_OPTIONS, MODES } from '../constants/sessions'
import type { Days, Item, Mode, View } from '../types'

type Elements = Pick<ElementTable, 'Box' | 'Button' | 'Text'>

type Handlers = {
  onDays: (days: Days) => unknown
  onMode: (mode: Mode) => unknown
  onReview: () => unknown
  onConfirm: () => unknown
  onCancel: () => unknown
  onRescan: () => unknown
}

const MODE_LABELS: Record<Mode, string> = { archive: 'Archive', delete: 'Delete' }

/** One batch of sessions, as both the preview and the confirmation list it. */
function itemRows({ Text }: Elements, items: Item[]) {
  return items.slice(0, BATCH_SIZE).map(item => (
    <Text>
      {item.days}d · {item.title}
    </Text>
  ))
}

export function pane(elements: Elements, view: View, handlers: Handlers) {
  const { Box, Button, Text } = elements
  const count = Math.min(view.eligible.length, BATCH_SIZE)
  const verb = MODE_LABELS[view.mode]
  const skipped = Object.entries(view.skipped)

  if (view.phase === 'busy') return <Text dimColor>Working…</Text>

  if (view.phase === 'confirm')
    return (
      <Box flexDirection="column" gap={1}>
        <Text bold>
          {verb} these {count} sessions?
        </Text>
        <Box flexDirection="column">{itemRows(elements, view.eligible)}</Box>
        {view.mode === 'delete' && <Text>Deletion cannot be undone. The app will ask once more.</Text>}
        <Box gap={1}>
          <Button key="confirm" label={`Confirm ${verb.toLowerCase()}`} onPress={handlers.onConfirm} />
          <Button key="cancel" label="Cancel" onPress={handlers.onCancel} />
        </Box>
      </Box>
    )

  return (
    <Box flexDirection="column" gap={1}>
      <Box gap={1}>
        <Text>Inactive over</Text>
        {DAY_OPTIONS.map(days => (
          <Button
            key={`days-${days}`}
            label={days === view.days ? `● ${days}d` : `${days}d`}
            onPress={() => handlers.onDays(days)}
          />
        ))}
      </Box>
      <Box gap={1}>
        <Text>Action</Text>
        {MODES.map(mode => (
          <Button
            key={mode}
            label={`${mode === view.mode ? '● ' : ''}${MODE_LABELS[mode]}`}
            onPress={() => handlers.onMode(mode)}
          />
        ))}
      </Box>
      {view.note !== '' && <Text>{view.note}</Text>}
      <Box flexDirection="column">
        <Text bold>{view.eligible.length} matching</Text>
        {itemRows(elements, view.eligible)}
        {view.eligible.length > BATCH_SIZE && (
          <Text dimColor>
            +{view.eligible.length - BATCH_SIZE} more in later batches of {BATCH_SIZE}
          </Text>
        )}
      </Box>
      {skipped.length > 0 && (
        <Text dimColor>Skipped: {skipped.map(([why, n]) => `${n} ${why}`).join(', ')}</Text>
      )}
      <Box gap={1}>
        {count > 0 && <Button key="act" label={`${verb} ${count}…`} onPress={handlers.onReview} />}
        <Button key="rescan" label="Rescan" onPress={handlers.onRescan} />
      </Box>
    </Box>
  )
}
