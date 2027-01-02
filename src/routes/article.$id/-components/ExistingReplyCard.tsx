import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import type { ExistingReply } from '../-existingReplies'

import {
  ArticleMedia,
  mediaFallbackText,
  useArticleThumbnail,
} from '@/components/ArticleMedia'
import { ExpandableText } from '@/components/ExpandableText'
import { FactCheckReplyTitle } from '@/components/FactCheckReplyTitle'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'

const TEXT_CLASS =
  '[&>p]:text-type-body-m [&>p]:text-text-secondary [&>button]:text-type-ui-m'

/**
 * A reply written for another message, to reuse on this one: its result, its text, the message
 * it was written for, and 直接用此回應.
 */
export function ExistingReplyCard({
  reply,
  onUse,
  disabled = false,
  failed = false,
}: {
  reply: ExistingReply
  onUse: () => void
  /** While a reply is being added. */
  disabled?: boolean
  /** Adding this reply failed. */
  failed?: boolean
}) {
  const { t } = useLingui()
  const { article } = reply
  const { shownThumbnail, onThumbnailError } = useArticleThumbnail(
    article.articleType,
    article.thumbnailUrl,
  )
  const fallback = mediaFallbackText(
    article.articleType,
    article.text,
    shownThumbnail,
  )
  return (
    <article className="flex flex-col gap-spacing-20 rounded-radius-10 bg-surface-base p-spacing-20">
      <div className="flex flex-col items-start gap-spacing-16 border-b border-dashed border-border-control pb-spacing-20 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-spacing-8">
          <p className="text-type-ui-m text-text-tertiary">
            {t`Message below was considered`}
          </p>
          <FactCheckReplyTitle
            type={reply.type}
            className="gap-spacing-4 text-type-heading-xs md:gap-spacing-4 md:text-type-heading-xs [&>svg]:size-[20px]"
          />
        </div>
        <Link
          to="/article/$id"
          params={{ id: article.id }}
          target="_blank"
          className={buttonVariants({ variant: 'outline', withIcon: true })}
        >
          <MaterialIcon name="open_in_new" />
          {t`View in new tab`}
        </Link>
      </div>

      <section className="flex flex-col gap-spacing-8">
        <h3 className="text-type-heading-xs text-text-primary">
          {t`Related reply`}
        </h3>
        <ExpandableText
          clampClassName="line-clamp-2 md:line-clamp-1"
          className={TEXT_CLASS}
        >
          {reply.text}
        </ExpandableText>
      </section>

      <section className="flex flex-col gap-spacing-8">
        <h3 className="text-type-heading-xs text-text-primary">
          {t`Related article`}
        </h3>
        <div className="flex gap-spacing-12 border-l-2 border-border-control pl-spacing-12">
          <ArticleMedia
            articleType={article.articleType}
            text={article.text}
            thumbnailUrl={shownThumbnail}
            onThumbnailError={onThumbnailError}
          />
          {fallback ? (
            <p className="text-type-body-m text-text-secondary">
              {t(fallback)}
            </p>
          ) : (
            <ExpandableText
              clampClassName="line-clamp-2 md:line-clamp-1"
              className={TEXT_CLASS}
            >
              {article.text}
            </ExpandableText>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-spacing-8 md:items-start">
        <Button onClick={onUse} disabled={disabled} focusableWhenDisabled>
          {t`Use this reply`}
        </Button>
        <FieldError>
          {failed && t`Your reply was not submitted. Please try again later.`}
        </FieldError>
      </div>
    </article>
  )
}
