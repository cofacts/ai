// The chat input box's unsent text, per session, kept in memory so it
// survives switching sessions within the tab. Outside React so that code
// with no component at hand (chatCache, when a stop gives a question back)
// can fill it; components read it with useChatDraft.

import { useCallback, useSyncExternalStore } from 'react'

const drafts = new Map<string, string>()
const listeners = new Set<() => void>()

export function getDraft(sessionId: string): string {
  return drafts.get(sessionId) ?? ''
}

export function setDraft(sessionId: string, text: string) {
  if (text) drafts.set(sessionId, text)
  else drafts.delete(sessionId)
  for (const listener of listeners) listener()
}

/** Puts `text` back ahead of anything typed since. */
export function restoreDraft(sessionId: string, text: string) {
  const typed = getDraft(sessionId)
  setDraft(sessionId, typed.trim() ? `${text}\n${typed}` : text)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The session's draft and its setter; re-renders when anyone changes it. */
export function useChatDraft(sessionId: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => getDraft(sessionId),
    () => '', // server render: no drafts
  )
  const set = useCallback(
    (text: string) => setDraft(sessionId, text),
    [sessionId],
  )
  return [value, set] as const
}
