import type { ElementTable, RenderNode } from 'claude-code'

import type { View } from '../types'
import { transition } from './status'

type Elements = Pick<ElementTable<'desktop'>, 'Box' | 'Button' | 'Svg' | 'Text'>

const switchSvg = (isOn: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="16" viewBox="0 0 28 16"><rect width="28" height="16" rx="8" fill="${isOn ? '#3b82f6' : '#8e8e93'}"/><circle cx="${isOn ? 20 : 8}" cy="8" r="6" fill="#ffffff"/></svg>`

/** The desktop control under the prompt. `rest` is what other mods drew there. */
export function footer(
  { Box, Button, Svg, Text }: Elements,
  { isEnabled, view, onToggle }: { isEnabled: boolean; view: View; onToggle: () => unknown },
  rest: RenderNode,
) {
  const label = isEnabled ? 'Router on' : 'Router off'

  return (
    <Box flexDirection="row" gap={1}>
      {isEnabled && view.running !== undefined && <Text dimColor>{transition(view.previous, view.running)}</Text>}
      <Text>Router</Text>
      <Button key="toggle" plain label={label} onPress={onToggle}>
        <Svg source={switchSvg(isEnabled)} width={28} height={16} alt={label} />
      </Button>
      {rest}
    </Box>
  )
}
