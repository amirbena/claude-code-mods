import type { Days, Mode } from '../types'

export const API_PREFIX = 'mcp__ccd_session_mgmt__'
export const DAY_MS = 86_400_000
export const BATCH_SIZE = 25 // the app's limit for one delete approval card
export const LIST_LIMIT = 500
export const RESTING_STATES = ['idle', 'unread', 'failed']

export const DAY_OPTIONS: readonly Days[] = [7, 14, 30]
export const MODES: readonly Mode[] = ['archive', 'delete']
/** What every opening of the pane starts from. */
export const DEFAULT_CHOICE: { days: Days; mode: Mode } = { days: 7, mode: 'archive' }

// How much of a failure is shown, by where it appears.
export const REPLY_PREVIEW_CHARS = 120
export const CALL_ERROR_CHARS = 160
export const ACTION_ERROR_CHARS = 200
export const NOTE_ERROR_CHARS = 240
