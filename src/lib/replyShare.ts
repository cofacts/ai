import type { ReplyType } from '@/components/FactCheckReplyTitle'
import { termsText } from '@/lib/terms'

/**
 * The og:image card and what 分享 sends are in zh-TW whatever the reader's language, so
 * their wording stays here instead of going through lingui.
 *
 * This full wording is for og:image:alt and the shared text; the card itself uses the short
 * OG_REPLY_TYPE_LABEL. Wording from the a11y guide: always 含有不實訊息, never 含有錯誤訊息.
 */
export const replyTypeText: Record<ReplyType, string> = {
  RUMOR: '含有不實訊息',
  NOT_RUMOR: '含有正確訊息',
  OPINIONATED: '含有個人意見',
  NOT_ARTICLE: '不在查證範圍',
}

/** REFERENCE_TITLE (FactCheckReplyTitle) in zh-TW; keep the two in step. */
const referenceTitleText: Partial<Record<ReplyType, string>> = {
  RUMOR: '資料佐證',
  NOT_RUMOR: '資料佐證',
  OPINIONATED: '不同意見出處',
}

/**
 * What 分享 sends or copies for one reply, as rumors-site's ReplyShare: the
 * result, the reason, the page link, the references, and the license.
 */
export function replyShareText({
  type,
  text,
  reference,
  articleUrl,
}: {
  type: ReplyType
  text: string | null | undefined
  reference: string | null | undefined
  /** The page the reply is read on (/article/:id or /reply/:id), without its query or hash. */
  articleUrl: string
}) {
  const referenceTitle = referenceTitleText[type]
  return (
    `${replyTypeText[type]}\n` +
    `【理由】${(text ?? '').trim()}\n` +
    `↓詳細解釋↓\n` +
    `${articleUrl}\n` +
    (referenceTitle
      ? `↓${referenceTitle}↓\n${(reference ?? '').trim()}\n`
      : '') +
    `--\n` +
    `ℹ️ ${termsText('此資訊')}\n`
  )
}

export type ShareResult = 'shared' | 'copied' | 'aborted'

/**
 * Hands `text` to the system share sheet where there is one, or copies it to the clipboard.
 * Closing the share sheet is `aborted`, not a failure; any other failure throws.
 */
export async function shareOrCopy(text: string): Promise<ShareResult> {
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ text })
      return 'shared'
    }
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      return 'aborted'
    throw error
  }
}
