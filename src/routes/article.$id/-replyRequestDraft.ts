// A 補充 that could not be sent because the session had expired. Logging in leaves the page, so
// the text waits here until the visitor is back. sessionStorage: it is for this tab only, and
// is gone when the tab closes.
const keyOf = (articleId: string) => `cofacts:reply-request-draft:${articleId}`

/** Browser only. null when there is no draft, or storage is blocked. */
export function loadReplyRequestDraft(articleId: string): string | null {
  try {
    return window.sessionStorage.getItem(keyOf(articleId))
  } catch {
    return null
  }
}

export function saveReplyRequestDraft(articleId: string, reason: string) {
  try {
    window.sessionStorage.setItem(keyOf(articleId), reason)
  } catch {
    // Storage is full or blocked: logging in still works, without the text.
  }
}

export function clearReplyRequestDraft(articleId: string) {
  try {
    window.sessionStorage.removeItem(keyOf(articleId))
  } catch {
    // See saveReplyRequestDraft.
  }
}
