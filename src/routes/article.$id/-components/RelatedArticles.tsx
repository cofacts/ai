import { useLingui } from '@lingui/react/macro'
import { Link } from '@tanstack/react-router'
import { summarizeText } from '../-lib'
import type { ReactNode } from 'react'

import type { ArticleTypeEnum } from '@/server/gql/graphql'
import {
  mediaFallbackText,
  useArticleThumbnail,
} from '@/components/ArticleMedia'
import { cn } from '@/lib/utils'

export type RelatedArticle = {
  id: string
  text: string
  articleType: ArticleTypeEnum
  /** IMAGE only (rumors-api `attachmentUrl(variant: THUMBNAIL)`); see ArticleCard. */
  thumbnailUrl?: string | null
  replyRequestCount: number
  replyCount: number
}

export type RelatedArticlesProps = {
  /** 「2人回報以下訊息組合變體」 or 「相似可疑訊息」. */
  title: string
  articles: ReadonlyArray<RelatedArticle>
  /** Said in place of the list when it is empty. */
  emptyText?: string
  /** Below the list, e.g. when the group was last sent. */
  footer?: ReactNode
  className?: string
}

/**
 * A card of messages in the right column of /article/:id (Penpot
 * MessagePage-1440, 「搭配訊息」 and 「相似可疑訊息」): 訊息組合, the messages
 * people sent together with this one (rumors-site CooccurrenceSection), and
 * 相似可疑訊息 (rumors-site's Similar messages). Each message is a link to its
 * page: the start of its text, or its picture, and how often it was reported
 * and answered.
 */
export function RelatedArticles({
  title,
  articles,
  emptyText,
  footer,
  className,
}: RelatedArticlesProps) {
  return (
    <div
      className={cn(
        // Penpot draws it on the grey page; on today's white page, an outline
        // makes it a card (see AiAnalysisPanel).
        'flex flex-col gap-spacing-12 rounded-radius-10 border border-border-subtle bg-surface-base p-spacing-20 md:p-spacing-32',
        className,
      )}
    >
      <h3 className="border-b border-border-control pb-spacing-12 text-type-heading-xs text-text-primary">
        {title}
      </h3>
      {articles.length === 0 ? (
        <p className="text-type-body-m text-text-secondary">{emptyText}</p>
      ) : (
        <ul className="flex flex-col">
          {articles.map((article) => (
            <li
              key={article.id}
              // Penpot's dashed border-control lines between the messages.
              className="border-b border-dashed border-border-control py-spacing-12 first:pt-0 last:border-b-0 last:pb-0"
            >
              <RelatedArticleLink article={article} />
            </li>
          ))}
        </ul>
      )}
      {footer && (
        <p className="text-type-body-s text-text-tertiary">{footer}</p>
      )}
    </div>
  )
}

function RelatedArticleLink({ article }: { article: RelatedArticle }) {
  const { shownThumbnail, onThumbnailError } = useArticleThumbnail(
    article.articleType,
    article.thumbnailUrl,
  )
  const { t } = useLingui()
  const fallbackMessage = mediaFallbackText(
    article.articleType,
    article.text,
    shownThumbnail,
  )
  const fallback = fallbackMessage && t(fallbackMessage)

  return (
    <Link
      to="/article/$id"
      params={{ id: article.id }}
      className="group flex flex-col gap-spacing-4"
    >
      {shownThumbnail ? (
        // An image message shows its picture, as on rumors-site; its text (OCR)
        // names it.
        <img
          src={shownThumbnail}
          alt={
            article.text
              ? `圖片訊息：${summarizeText(article.text, 60)}`
              : '圖片訊息'
          }
          onError={() => onThumbnailError(shownThumbnail)}
          loading="lazy"
          // Penpot draws it 226×226; capped so it doesn't blow up (and blur)
          // where the column is wide, under the middle one at lg–xl.
          className="aspect-square w-full max-w-[226px] rounded-radius-5 object-cover"
        />
      ) : (
        <span
          className={cn(
            'line-clamp-3 text-type-body-m [overflow-wrap:anywhere] group-hover:underline',
            article.text ? 'text-text-primary' : 'text-text-tertiary',
          )}
        >
          {article.text || fallback || '語音訊息'}
        </span>
      )}
      <span className="text-type-body-s text-text-tertiary">
        被回報 {article.replyRequestCount} 次｜有 {article.replyCount}{' '}
        則查核回應
      </span>
    </Link>
  )
}
