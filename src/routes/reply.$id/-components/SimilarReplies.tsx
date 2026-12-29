import { useId } from 'react'
import { Link } from '@tanstack/react-router'
import { Plural, useLingui } from '@lingui/react/macro'

import { cn } from '@/lib/utils'

export type SimilarReply = {
  id: string
  text: string
  /** How many messages use it; see `countCitations`. */
  citationCount: number
  citationCountCapped: boolean
}

/**
 * 相似回應 on /reply/:id (rumors-site's side section of the same name): replies whose text is
 * close to this one, each a link to its own page with how many messages use it.
 */
export function SimilarReplies({
  replies,
  className,
}: {
  replies: ReadonlyArray<SimilarReply>
  className?: string
}) {
  const { t } = useLingui()
  const headingId = useId()

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'flex flex-col gap-spacing-16 rounded-radius-10 border border-border-control bg-surface-base p-spacing-20',
        className,
      )}
    >
      <h2 id={headingId} className="text-type-heading-xs text-text-primary">
        {t`Similar replies`}
      </h2>
      {replies.length === 0 ? (
        <p className="text-type-body-m text-text-secondary">
          {t`No similar replies found`}
        </p>
      ) : (
        <ul className="flex flex-col">
          {replies.map((reply) => (
            <li
              key={reply.id}
              className="border-t border-border-control first:border-t-0"
            >
              <SimilarReplyLink reply={reply} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function SimilarReplyLink({ reply }: { reply: SimilarReply }) {
  const countId = useId()
  // Named as in FactCheckReply, so the message is the same one.
  const { citationCount } = reply
  return (
    // The whole item is the link; the count describes it rather than naming it.
    <Link
      to="/reply/$id"
      params={{ id: reply.id }}
      aria-describedby={countId}
      className="flex flex-col gap-spacing-4 py-spacing-12 text-text-primary hover:text-text-link"
    >
      <span className="line-clamp-3 text-type-body-m wrap-anywhere whitespace-pre-line">
        {reply.text}
      </span>
      <span id={countId} className="text-type-body-s text-text-secondary">
        {reply.citationCountCapped ? (
          <Plural
            value={citationCount}
            one="Used # time or more"
            other="Used # times or more"
          />
        ) : (
          <Plural
            value={citationCount}
            one="Used # time"
            other="Used # times"
          />
        )}
      </span>
    </Link>
  )
}
