import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Family, Level, View } from '../types'

// Off until the person confirms, and never kept past the session.
const routerEnabled = atom({ plugin: 'model-router', key: 'routerEnabled' } as const, false)

// The model chosen on enabling. Work that cannot be classified runs on it.
const baseline = atom({ plugin: 'model-router', key: 'baseline' } as const, 'sonnet' as Family)

// The highest model approved for this session. Approvals raise it; nothing
// but turning the router off (or a new session) lowers it.
const ceiling = atom({ plugin: 'model-router', key: 'ceiling' } as const, 'sonnet' as Family)

// The families this environment can use, found on enabling.
const available = atom(
  { plugin: 'model-router', key: 'available' } as const,
  ['haiku', 'sonnet', 'opus'] as readonly Family[],
)

// What the footer control and the status line show; the models are the ones that answered.
const view = atom({ plugin: 'model-router', key: 'view' } as const, {} as View)

export function readEnabled($: EngineInterface) {
  return read($, routerEnabled)
}

export function readBaseline($: EngineInterface) {
  return read($, baseline)
}

export function readCeiling($: EngineInterface) {
  return read($, ceiling)
}

export function readAvailable($: EngineInterface) {
  return read($, available)
}

export function readView($: EngineInterface) {
  return read($, view)
}

export async function writeEnabled($: EngineInterface, isEnabled: boolean): Promise<void> {
  await update($, routerEnabled, () => isEnabled)
}

export async function writeBaseline($: EngineInterface, family: Family): Promise<void> {
  await update($, baseline, () => family)
}

export async function writeCeiling($: EngineInterface, family: Family): Promise<void> {
  await update($, ceiling, () => family)
}

export async function writeAvailable($: EngineInterface, families: readonly Family[]): Promise<void> {
  await update($, available, () => families)
}

export async function updateView($: EngineInterface, change: (was: View) => View): Promise<void> {
  await update($, view, change)
}

type Memory = {
  prompt: string
  /**
   * The ongoing task's level, undefined when none is known (the baseline then
   * runs). A follow-up inherits it, never below normal.
   */
  level: Level | undefined
  /** The routed main-chat turn: decided on its first request, held for the rest. */
  turn: { id: string; model: string | undefined } | undefined
  /**
   * The lowest rank declined for the ongoing task: nothing at or above it is
   * asked about again until a new task starts.
   */
  declined: number | undefined
  /** Approved ids of no recognizable family, which the ceiling cannot express. */
  approvedIds: Set<string>
  /** Escalations are decided one at a time, so parallel subagents share a dialog. */
  queue: Promise<unknown>
  /** Whether the activation dialogs are up. */
  isAsking: boolean
  /**
   * The ceiling as last raised. A dispatch reads `$.state` as of one moment, so
   * an approval given in another one is only visible here.
   */
  raised: Family | undefined
  /**
   * Counts the times routing stopped (off, /clear, resume), so an answer or a
   * request left over from before changes nothing.
   */
  run: number
}

/** What lives only as long as the loaded module. */
export const memory: Memory = {
  prompt: '',
  level: undefined,
  turn: undefined,
  declined: undefined,
  approvedIds: new Set(),
  queue: Promise.resolve(),
  isAsking: false,
  raised: undefined,
  run: 0,
}

/** Drops the ongoing task and every approval held in memory. */
export function forget(): void {
  memory.level = undefined
  memory.turn = undefined
  memory.declined = undefined
  memory.approvedIds.clear()
  memory.raised = undefined
}
