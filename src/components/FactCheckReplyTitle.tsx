import { StatusIcon } from './icons/StatusIcon'
import type { ReplyType } from './icons/StatusIcon'
import { cn } from '@/lib/utils'

export type { ReplyType }

/** Wording from the a11y guide: always 含有不實訊息, never 含有錯誤訊息. */
export const replyTypeText: Record<ReplyType, string> = {
  RUMOR: '含有不實訊息',
  NOT_RUMOR: '含有正確訊息',
  OPINIONATED: '含有個人意見',
  NOT_ARTICLE: '不在查證範圍',
}

/**
 * The heading above a reply's references (rumors-site TYPE_REFERENCE_TITLE). NOT_ARTICLE has
 * none: rumors-site shows no references for it.
 */
export const REFERENCE_TITLE: Partial<Record<ReplyType, string>> = {
  RUMOR: '資料佐證',
  NOT_RUMOR: '資料佐證',
  OPINIONATED: '不同意見出處',
}

const textClass: Record<ReplyType, string> = {
  RUMOR: 'text-status-incorrect',
  NOT_RUMOR: 'text-status-correct',
  OPINIONATED: 'text-status-opinion',
  NOT_ARTICLE: 'text-status-outofscope',
}

/**
 * Penpot Content/FactCheckReply-Title. A fact-check result is always text + shape + color (R1);
 * this is the one place that turns a reply type into status colors.
 */
export function FactCheckReplyTitle({
  type,
  author,
  className,
}: {
  type: ReplyType
  /** Shown as「{author} 認為{type}」. */
  author?: string
  className?: string
}) {
  return (
    <p
      className={cn(
        'flex items-center gap-spacing-12 text-type-heading-xs md:gap-spacing-20 md:text-type-heading-s',
        textClass[type],
        className,
      )}
    >
      <StatusIcon type={type} />
      <span>
        {author && <>{author} 認為</>}
        {replyTypeText[type]}
      </span>
    </p>
  )
}
