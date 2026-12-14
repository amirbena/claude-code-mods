export type DeleteRequest = { session_ids?: string[]; force_worktree_cleanup?: boolean }

/**
 * Judges a delete call against the confirmed list: `unrelated` names none of it,
 * `refused` adds others or forces cleanup, `confirmed` uses the confirmation up.
 */
export function judgeDelete(confirmed: string[], request: DeleteRequest): 'unrelated' | 'refused' | 'confirmed' {
  const asked = request.session_ids ?? []
  if (!asked.some(id => confirmed.includes(id))) return 'unrelated'
  if (request.force_worktree_cleanup || !asked.every(id => confirmed.includes(id))) return 'refused'
  return 'confirmed'
}
