import type { EngineInterface } from 'claude-code'

import { API_PREFIX, CALL_ERROR_CHARS, LIST_LIMIT, REPLY_PREVIEW_CHARS } from '../constants/sessions'
import type { Session } from '../types'
import { readSavedOutput } from './saved-output'

// An oversized reply arrives as a notice naming the file the runtime saved it to.
const OVERSIZE_NOTICES = [
  /^<persisted-output>\s+Output too large \([^)\n]*\)\. Full output saved to:[ \t]*([^\r\n]+)/,
  /^(?:Error: )?result \([^)\n]*\) exceeds maximum allowed tokens\. Output has been saved to ([^\r\n]+?)\.(?:\r?\n|$)/,
]

/** What a session tool answered, whichever shape it came back in. */
type Reply = { deny?: string; text?: string; isError?: boolean; result?: unknown }
type TextBlock = { type?: unknown; text?: unknown }

async function callTool($: EngineInterface, name: string, args: Record<string, unknown>) {
  const ran = (await $.tool.call({ tool: `${API_PREFIX}${name}`, ...args })) as Reply
  const raw =
    typeof ran.result === 'string'
      ? ran.result
      : Array.isArray(ran.result)
        ? ran.result.map((block: TextBlock) => block.text ?? '').join('')
        : ''
  const text = ran.deny ?? ran.text ?? raw
  if (ran.deny || ran.isError) throw new Error(`${name}: ${text.slice(0, CALL_ERROR_CHARS)}`)
  return { text, raw }
}

/** Parses a whole reply, which the runtime may have saved as a list of text blocks. */
function parse(text: string): unknown {
  const value: unknown = JSON.parse(text)
  const isBlocks =
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((block: TextBlock | null) => block?.type === 'text' && typeof block.text === 'string')
  return isBlocks ? JSON.parse((value as TextBlock[]).map(block => block.text).join('')) : value
}

/** Anything but complete JSON throws: a preview or a partial reply is never used. */
async function callJson($: EngineInterface, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { text, raw } = await callTool($, name, args)
  const body = text.trim()
  const path = OVERSIZE_NOTICES.map(notice => notice.exec(body)?.[1]).find(Boolean)
  if (!path) {
    if (!body.startsWith('[') && !body.startsWith('{'))
      throw new Error(`${name} did not return JSON: ${body.slice(0, REPLY_PREVIEW_CHARS).replace(/\s+/g, ' ')}`)
  } else {
    // The structured result may still hold the whole reply.
    try {
      return parse(raw)
    } catch {}
  }
  const full = path ? await readSavedOutput($, name, path.trim()) : body
  try {
    return parse(full)
  } catch {
    throw new Error(`${name} returned incomplete or invalid JSON`)
  }
}

function isSession(value: unknown): value is Session {
  return typeof (value as Session | null | undefined)?.sessionId === 'string'
}

export async function getSession($: EngineInterface, id: string): Promise<Session> {
  const session = await callJson($, 'get_session', { session_id: id })
  if (!isSession(session)) throw new Error('get_session returned no session')
  return session
}

/** Every session, or a throw: a list that may be incomplete is never returned. */
export async function listSessions($: EngineInterface): Promise<Session[]> {
  const rows = await callJson($, 'list_sessions', { limit: LIST_LIMIT })
  if (!Array.isArray(rows) || !rows.every(isSession))
    throw new Error('list_sessions returned no session list')
  // A full page may be cut off, which would hide sessions.
  if (rows.length >= LIST_LIMIT) throw new Error(`more than ${LIST_LIMIT - 1} sessions; the list may be incomplete`)
  return rows
}

export async function archiveSession($: EngineInterface, id: string, reason: string): Promise<void> {
  await callTool($, 'archive_session', { session_id: id, reason })
}
