import type { EngineInterface } from 'claude-code'

import { displayName } from '../logic/models'
import type { BaselineChoice } from '../logic/baseline'
import type { Family, Level, Task } from '../types'

const ENABLE_QUESTION =
  'Enable Model Router?\nAutomatically selects the most suitable model for each task. Upgrades beyond your approved baseline require confirmation.'

const WHY: Record<Level, string> = {
  simple: 'it is a small task',
  normal: 'it is regular engineering work',
  hard: 'it needs complex reasoning, such as an architectural decision, difficult debugging or a cross-cutting change',
  exceptional: 'it looks exceptionally demanding, beyond what Opus is meant for',
}

const TASK_PREVIEW_CHARS = 80

// Every answer below counts only when it is exactly the expected label, and a
// dialog that is dismissed or cannot be shown throws or means no.

export async function confirmsEnable($: EngineInterface): Promise<boolean> {
  return (await $.ui.ask(ENABLE_QUESTION, { header: 'Router', options: ['Enable', 'Cancel'] })) === 'Enable'
}

/** The second activation dialog. undefined is a cancel. */
export async function askBaseline($: EngineInterface, { question, choices }: BaselineChoice): Promise<Family | undefined> {
  const labels = choices.map(([label]) => label)
  // The dialog takes four options at most; dismissing it cancels too.
  if (labels.length < 4) labels.push('Cancel')
  const answer = await $.ui.ask(question, { header: 'Router', options: labels })

  return choices.find(([label]) => label === answer)?.[1]
}

/** Whether going above `cap` was approved. Dismissed, or nobody to ask, is no. */
export async function approvesEscalation($: EngineInterface, model: string, cap: Family, task: Task): Promise<boolean> {
  const text = task.text.replace(/\s+/g, ' ').trim()
  const preview = text.length > TASK_PREVIEW_CHARS ? `${text.slice(0, TASK_PREVIEW_CHARS)}…` : text
  const about = text === '' ? '' : ` Task: "${preview}".`
  try {
    const answer = await $.ui.ask(
      `Use ${displayName(model)}? The router picked it because ${WHY[task.level]}.${about} Approving allows ${displayName(model)} and below for the rest of this session.`,
      { header: 'Router', options: ['Approve', `Stay on ${displayName(cap)}`] },
    )

    return answer === 'Approve'
  } catch {
    return false
  }
}
