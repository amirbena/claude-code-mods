import type { EngineInterface } from 'claude-code'

import { detect } from '../logic/availability'
import { baselineChoice } from '../logic/baseline'
import { sessionModel } from '../services/models'
import {
  forget,
  memory,
  readEnabled,
  readView,
  updateView,
  writeAvailable,
  writeBaseline,
  writeCeiling,
  writeEnabled,
} from '../state/session'
import { askBaseline, confirmsEnable } from '../ui/dialogs'
import { statusText } from '../ui/status'

/** On the desktop the footer control replaces the status line. */
export async function show($: EngineInterface): Promise<void> {
  const isEnabled = await readEnabled($)
  const view = await readView($)
  const surfaces = await $.session.surfaces()
  const hasControl = surfaces.includes('desktop') && !surfaces.includes('terminal')
  $.ui.status(hasControl ? undefined : statusText(isEnabled, view))
}

async function setEnabled($: EngineInterface, isEnabled: boolean): Promise<void> {
  await writeEnabled($, isEnabled)
  // Turning the router off clears what it last did, so nothing stale shows later.
  if (!isEnabled) await updateView($, () => ({}))
  await show($)
}

/** Immediate. The task level goes too: work done while off is not followed. */
export async function disable($: EngineInterface): Promise<void> {
  memory.run += 1
  forget()
  await setEnabled($, false)
}

/**
 * Turns the router on after both dialogs. Cancel, a dismissed dialog, other
 * text, or a run with no one to ask leaves it off.
 */
export async function enable($: EngineInterface, fable: string): Promise<void> {
  if (memory.isAsking || (await readEnabled($))) return
  memory.isAsking = true
  const asked = memory.run
  try {
    if (!(await confirmsEnable($)) || asked !== memory.run) return
    const current = await sessionModel($)
    const families = await detect($, current, fable)
    const choice = baselineChoice(current, families)
    const chosen = typeof choice === 'string' ? choice : await askBaseline($, choice)
    if (chosen !== undefined && asked === memory.run) {
      forget()
      await writeAvailable($, families)
      await writeBaseline($, chosen)
      await writeCeiling($, chosen)
      await setEnabled($, true)
    }
  } catch {
    // Dismissed.
  } finally {
    memory.isAsking = false
  }
}
