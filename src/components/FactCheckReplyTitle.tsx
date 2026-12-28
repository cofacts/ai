import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'

import { StatusIcon } from './icons/StatusIcon'
import type { MessageDescriptor } from '@lingui/core'
import type { ReplyType } from './icons/StatusIcon'
import { cn } from '@/lib/utils'

export type { ReplyType }

/**
 * rumors-site's msgids, so ja comes with them. The zh-TW wording follows the a11y guide: always
 * 含有不實訊息, never rumors-site's 含有錯誤訊息. en.po capitalizes them for a title.
 */
const TITLE = {
  RUMOR: msg`contains misinformation`,
  NOT_RUMOR: msg`contains true information`,
  OPINIONATED: msg`contains personal perspective`,
  NOT_ARTICLE: msg`invalid request`,
} as const

/**
 * One whole sentence per result, so each language can word 「{author} 認為…」. `{author}` is an
 * ICU placeholder, filled in at render.
 */
const TITLE_BY_AUTHOR = {
  RUMOR: msg({ message: '{author} thinks it contains misinformation' }),
  NOT_RUMOR: msg({ message: '{author} thinks it contains true information' }),
  OPINIONATED: msg({
    message: '{author} thinks it contains personal perspective',
  }),
  NOT_ARTICLE: msg({
    message: '{author} thinks it is outside the scope of fact-checking',
  }),
} as const

/**
 * The heading above a reply's references (rumors-site TYPE_REFERENCE_TITLE). NOT_ARTICLE has
 * none: rumors-site shows no references for it.
 */
export const REFERENCE_TITLE: Partial<Record<ReplyType, MessageDescriptor>> = {
  RUMOR: msg`References`,
  NOT_RUMOR: msg`References`,
  OPINIONATED: msg`Opinion Sources`,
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
  const { t, i18n } = useLingui()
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
        {author
          ? i18n._({ ...TITLE_BY_AUTHOR[type], values: { author } })
          : t(TITLE[type])}
      </span>
    </p>
  )
}
