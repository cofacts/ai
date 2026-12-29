import type { ReplyType } from '@/components/FactCheckReplyTitle'

export const REPLY_TYPES: ReadonlyArray<ReplyType> = [
  'NOT_ARTICLE',
  'OPINIONATED',
  'NOT_RUMOR',
  'RUMOR',
]

export type ReplyInput = {
  type: ReplyType
  text: string
  reference: string
}

/** 不在查證範圍 first, as on rumors-site. */
export const EMPTY_REPLY: ReplyInput = {
  type: 'NOT_ARTICLE',
  text: '',
  reference: '',
}

// The draft stays in this browser, so leaving the editor, a reload or logging in
// doesn't lose it (rumors-site's ReplyForm/context). rumors-site keeps one draft
// for the whole site; here each message has its own, so a half-written reply
// never shows up under another message.
const keyOf = (articleId: string) => `cofacts:reply-draft:${articleId}`

/** Browser only. null when there is no draft, or storage is blocked or broken. */
export function loadReplyDraft(articleId: string): ReplyInput | null {
  try {
    const draft = JSON.parse(
      window.localStorage.getItem(keyOf(articleId)) ?? 'null',
    ) as Partial<Record<keyof ReplyInput, unknown>> | null
    if (!draft) return null
    return {
      type: REPLY_TYPES.find((type) => type === draft.type) ?? EMPTY_REPLY.type,
      text: typeof draft.text === 'string' ? draft.text : '',
      reference: typeof draft.reference === 'string' ? draft.reference : '',
    }
  } catch {
    return null
  }
}

export function saveReplyDraft(articleId: string, draft: ReplyInput) {
  try {
    window.localStorage.setItem(keyOf(articleId), JSON.stringify(draft))
  } catch {
    // Storage is full or blocked: the form still works, without a draft.
  }
}

export function clearReplyDraft(articleId: string) {
  try {
    window.localStorage.removeItem(keyOf(articleId))
  } catch {
    // See saveReplyDraft.
  }
}
