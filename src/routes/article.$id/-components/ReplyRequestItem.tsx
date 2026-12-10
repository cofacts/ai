import type { ReplyVote } from '@/components/ReactionGroup'
import type { CofactsUser } from '@/lib/auth'

import { ReactionGroup } from '@/components/ReactionGroup'
import { UserAvatar } from '@/components/UserAvatar'
import { splitLinks } from '@/lib/linkify'
import { formatDate, formatDateTime } from '@/lib/timeAgo'

export type ReplyRequestItemProps = {
  /** The author; null when rumors-api doesn't say who wrote it. */
  user: Pick<
    CofactsUser,
    'name' | 'avatarUrl' | 'avatarType' | 'avatarData'
  > | null
  reason: string
  /** When it was last written (rumors-site shows `updatedAt`). */
  date?: string | null
  positiveCount: number
  negativeCount: number
  ownVote?: 'UPVOTE' | 'DOWNVOTE' | null
  /** The viewer's own 補充: marked, and the votes are disabled (rumors-site). */
  isOwn?: boolean
  /** See ReactionGroup: pressing your own vote again sends NEUTRAL. */
  onVote?: (vote: ReplyVote) => void
  /** Disables the votes (R5), e.g. while a vote is being saved. */
  voteDisabled?: boolean
  /** 檢舉. Left out when the viewer can't report it: logged out, or their own. */
  onReport?: () => void
}

/**
 * One 網友補充 (Penpot Content/MessageListItem; rumors-site ReplyRequestReason): the author's
 * avatar, name and date, the reason, and Feedback/ReactionGroup with 檢舉.
 */
export function ReplyRequestItem({
  user,
  reason,
  date,
  positiveCount,
  negativeCount,
  ownVote,
  isOwn = false,
  onVote,
  voteDisabled,
  onReport,
}: ReplyRequestItemProps) {
  const name = user?.name || '某位網友'
  return (
    <article aria-label={`${name}的補充`} className="flex gap-spacing-16">
      <UserAvatar
        user={
          user ?? { name, avatarUrl: null, avatarType: null, avatarData: null }
        }
        size={40}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-spacing-8">
        <p className="flex flex-wrap items-baseline gap-x-spacing-12 gap-y-spacing-4">
          <span className="text-type-heading-xs text-text-primary">{name}</span>
          {isOwn && (
            <span className="text-type-ui-s text-text-secondary">你的補充</span>
          )}
          {date && (
            // Penpot binds text-disabled; text-tertiary is the date color elsewhere on the page
            // and passes 4.5:1, which text that must be read needs.
            <time
              dateTime={date}
              title={formatDateTime(date)}
              suppressHydrationWarning
              className="text-type-ui-m text-text-tertiary"
            >
              {formatDate(date)}
            </time>
          )}
        </p>
        <p className="text-type-body-m whitespace-pre-wrap wrap-anywhere text-text-primary">
          {splitLinks(reason).map((part, index) =>
            part.type === 'link' ? (
              <a
                key={index}
                href={part.value}
                target="_blank"
                // Links in a 補充 are user content, not endorsements.
                rel="ugc nofollow noopener noreferrer"
                className="text-text-link underline"
              >
                {part.value}
              </a>
            ) : (
              part.value
            ),
          )}
        </p>
        <ReactionGroup
          type="report"
          itemLabel="這則補充"
          positiveCount={positiveCount}
          negativeCount={negativeCount}
          ownVote={ownVote}
          onVote={onVote}
          voteDisabled={voteDisabled || isOwn}
          onReport={onReport}
        />
      </div>
    </article>
  )
}
