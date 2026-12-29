import { useId, useState } from 'react'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import { createFileRoute, notFound, useLocation } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'

import { SimilarReplies } from './-components/SimilarReplies'
import {
  getReplyHead,
  isOnBlockedOnly,
  isUsageListCapped,
  splitReplyUsages,
} from './-lib'
import type { ReplyType } from '@/components/FactCheckReplyTitle'
import type { ReplyFeedbackReason } from '@/components/ReplyFeedback'

import { ArticleCard } from '@/components/ArticleCard'
import { FactCheckReply } from '@/components/FactCheckReply'
import { LicenseNotice } from '@/components/LicenseNotice'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'
import { countCitations } from '@/lib/citations'
import { getSiteName } from '@/lib/i18n/pageMeta'
import { useLocale } from '@/lib/i18n/useLocale'
import { getPageOrigin } from '@/lib/pageOrigin'
import { replyShareText, shareOrCopy } from '@/lib/replyShare'
import { canReportAbuse, getSpamReportUrl } from '@/lib/spamReport'
import { formatDate, formatDateTime } from '@/lib/timeAgo'
import { cn } from '@/lib/utils'
import {
  articleReplyFeedbacksQuery,
  updateArticleReplyStatus,
  voteArticleReply,
} from '@/server/articleReplies.functions'
import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

/**
 * /reply/:id — 單一回應. No Penpot design: built from the components of /article/:id. Ported
 * from rumors-site's pages/reply/[id].js: the reply as it is on the first message it was added
 * to, the messages that use it, and 相似回應.
 */

/** Text, not an empty string: an id that can't exist would make rumors-api fail the query. */
function validateId(id: unknown) {
  if (typeof id !== 'string' || !id) throw new Error('id must be text')
  return id
}

export const getReply = createServerFn({ method: 'GET' })
  .validator(validateId)
  .handler(async ({ data: id }) => {
    const { GetReply: reply, GetUser: user } = await cofactsExec(
      graphql(`
        query GetReply($id: String!) {
          GetReply(id: $id) {
            id
            text
            reference
            createdAt
            # The reply's author. Not taken from the first link: rumors-api may cut it off.
            user {
              id
              name
              avatarUrl
              avatarType
              avatarData
            }
            hyperlinks {
              url
              title
              summary
              topImageUrl
            }
            # Every status: BLOCKED ones only to tell when rumors-api cut the list short
            # (countCitations) and when the reply is on no message anyone may see.
            articleReplies(statuses: [NORMAL, DELETED, BLOCKED]) {
              articleId
              replyId
              replyType
              status
              createdAt
              # Only the reply's author may delete or restore it.
              canUpdateStatus
              positiveFeedbackCount
              negativeFeedbackCount
              ownVote
              user {
                id
                name
                avatarUrl
                avatarType
                avatarData
              }
              article {
                id
                text
                articleType
                replyCount
                replyRequestCount
                createdAt
                attachmentUrl(variant: THUMBNAIL)
              }
            }
            similarReplies(orderBy: [{ _score: DESC }]) {
              edges {
                node {
                  id
                  text
                  articleReplies(statuses: [NORMAL, DELETED, BLOCKED]) {
                    status
                  }
                }
              }
            }
          }
          # Logged in or not, for a reply on no visible message.
          GetUser {
            id
          }
        }
      `),
      { id },
    )
    if (!reply) return null

    const usages = reply.articleReplies.flatMap(({ article, ...usage }) =>
      article ? [{ ...usage, article }] : [],
    )
    const { original, others } = splitReplyUsages(usages)
    // rumors-site: a reply only on BLOCKED messages shows its text to logged-in users only,
    // and stays out of search engines. Its text, references (often the spam link itself) and
    // author are left out here, so they are not in a logged-out page's HTML.
    const hidden = !original
    const withheld = hidden && !user
    return {
      id: reply.id,
      text: withheld ? null : (reply.text ?? ''),
      hidden,
      author: withheld ? null : reply.user,
      createdAt: reply.createdAt,
      reference: withheld ? null : reply.reference,
      // The schema lets both a hyperlink and its url be null; a card needs a url.
      hyperlinks: withheld
        ? []
        : (reply.hyperlinks ?? []).flatMap((link) =>
            link?.url ? [{ ...link, url: link.url }] : [],
          ),
      ...countCitations(reply.articleReplies),
      usageListCapped: isUsageListCapped(reply.articleReplies),
      original: original ?? null,
      others,
      // Logged out, without the replies whose own page would hide them. A hidden reply's page
      // doesn't show this list.
      similarReplies: (hidden ? [] : reply.similarReplies.edges).flatMap(
        ({ node }) =>
          node.id === reply.id ||
          (!user && isOnBlockedOnly(node.articleReplies))
            ? []
            : [
                {
                  id: node.id,
                  text: node.text ?? '',
                  ...countCitations(node.articleReplies),
                },
              ],
      ),
    }
  })

// queryKey = [GraphQL operation name, variables]; key and queryFn live together.
export const replyQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetReply', id],
    queryFn: () => getReply({ data: id }),
    staleTime: 60_000,
  })

export const Route = createFileRoute('/reply/$id/')({
  // Awaited so a failed query reaches the router (500 + error component); an unknown id is a
  // 404. Only head()'s fields and `now` are returned: the page reads the rest from the cache.
  loader: async ({ context, params }) => {
    const reply = await context.queryClient.ensureQueryData(
      replyQuery(params.id),
    )
    if (!reply) throw notFound()
    return {
      // For head(), which leaves a hidden reply's text out. The router keeps this after logout.
      text: reply.hidden ? null : reply.text,
      hidden: reply.hidden,
      siteName: getSiteName(context.locale),
      url: `${getPageOrigin()}/reply/${encodeURIComponent(params.id)}`,
      // Taken once, so the server and the browser write 「3 小時前」 alike (FactCheckReply `now`).
      now: new Date().toISOString(),
    }
  },
  head: ({ loaderData }) => (loaderData ? getReplyHead(loaderData) : {}),
  // Start afresh on another reply opened from 相似回應: the router keeps the component mounted,
  // and an unsent vote reason would carry over to it.
  remountDeps: ({ params }) => params,
  component: ReplyPage,
})

type ReplyData = NonNullable<Awaited<ReturnType<typeof getReply>>>
type ReplyUsageRow = ReplyData['others'][number]

const REPLY_TYPES: ReadonlyArray<string> = [
  'RUMOR',
  'NOT_RUMOR',
  'OPINIONATED',
  'NOT_ARTICLE',
] satisfies ReadonlyArray<ReplyType>

const isReplyType = (type: string | null | undefined): type is ReplyType =>
  !!type && REPLY_TYPES.includes(type)

/** The page's address without its query or #anchor, for 分享 and 檢舉. */
const pageUrl = () => window.location.origin + window.location.pathname

function ReplyPage() {
  const { id } = Route.useParams()
  const { data } = useSuspenseQuery(replyQuery(id))
  // The loader threw notFound() when there was no reply.
  const reply = data!
  const { now } = Route.useLoaderData()
  const { t } = useLingui()
  const headingId = useId()
  const usedInId = useId()

  return (
    <main className="mx-auto flex w-full max-w-[1136px] flex-1 flex-col gap-spacing-48 px-spacing-20 py-spacing-32 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-spacing-32 lg:px-spacing-48">
      <div className="flex min-w-0 flex-col gap-spacing-48">
        <section aria-labelledby={headingId} className="flex flex-col">
          {/* The yellow banner of /article/:id's 查核回應, with the reply hanging from it. */}
          <h1
            id={headingId}
            className="rounded-t-radius-10 border border-border-accent bg-surface-accent-subtle p-spacing-20 text-type-heading-xs text-text-on-accent md:px-spacing-32 md:text-type-heading-s"
          >
            {t`This reply`}
          </h1>
          {reply.original ? (
            <ReplyPanel reply={reply} original={reply.original} now={now} />
          ) : (
            <HiddenReply text={reply.text} />
          )}
        </section>

        {reply.original && (
          <section
            aria-labelledby={usedInId}
            className="flex flex-col gap-spacing-16"
          >
            <h2 id={usedInId} className="text-type-heading-m text-text-primary">
              {t`The reply is used in the following messages`}
            </h2>
            <ul className="flex flex-col gap-spacing-16 md:gap-spacing-24">
              {[reply.original, ...reply.others].map((usage) => (
                <li key={usage.articleId}>
                  <ReplyUsageCard
                    usage={usage}
                    isOriginal={usage === reply.original}
                    addedByAuthor={
                      usage === reply.original &&
                      usage.user?.id === reply.author?.id
                    }
                    now={now}
                  />
                </li>
              ))}
            </ul>
            {reply.usageListCapped && (
              <p className="text-type-body-s text-text-secondary">
                {t`More messages may use this reply: only some of them are listed.`}
              </p>
            )}
          </section>
        )}
      </div>

      {reply.original && <SimilarReplies replies={reply.similarReplies} />}
    </main>
  )
}

/**
 * A reply on no message anyone may see (every link BLOCKED): its text to logged-in users only,
 * as rumors-site does.
 */
function HiddenReply({ text }: { text: string | null }) {
  const { t } = useLingui()
  const { user, login } = useAuth()
  const location = useLocation()
  return (
    <div className="flex flex-col gap-spacing-16 border border-t-0 border-border-accent bg-surface-base p-spacing-20 md:px-spacing-32 md:py-spacing-24">
      {/* A cached GetReply may still hold the text after logout. */}
      {user && text !== null ? (
        <p className="text-type-body-m whitespace-pre-line wrap-anywhere text-text-primary">
          {text}
        </p>
      ) : (
        <>
          <p className="text-type-body-m text-text-secondary">
            {t`Log in to view content`}
          </p>
          <Button
            variant="outline"
            className="self-start"
            onClick={() => login(location.pathname)}
          >
            {t`Login`}
          </Button>
        </>
      )}
    </div>
  )
}

/**
 * The reply as it is on the first message it was added to: FactCheckReply (with-link) with its
 * votes, reasons, 分享, 檢舉, and deleting or restoring it for its author (rumors-site's
 * ArticleReply). A deleted one takes no votes and is not shared, as on /article/:id.
 */
function ReplyPanel({
  reply,
  original,
  now,
}: {
  reply: ReplyData
  original: ReplyUsageRow
  now: string
}) {
  const { t } = useLingui()
  const { user, login } = useAuth()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [reasonsWanted, setReasonsWanted] = useState(false)
  const { articleId, replyId } = original
  const ids = { articleId, replyId }
  const deleted = original.status === 'DELETED'
  const { author } = reply
  const failed = t`That didn't work. Please try again later.`

  const feedbacks = useQuery({
    ...articleReplyFeedbacksQuery(ids),
    enabled: reasonsWanted,
  })

  // The reply shows on its message's page too.
  const refresh = (...more: Array<ReadonlyArray<unknown>>) =>
    Promise.all(
      [['GetReply', reply.id], ['GetArticle', articleId], ...more].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    )

  const updateStatus = useMutation({
    mutationFn: (status: 'NORMAL' | 'DELETED') =>
      updateArticleReplyStatus({ data: { ...ids, status } }),
    onMutate: () => setStatusMessage(null),
    onSuccess: async (_, status) => {
      // Keep the button disabled until the page shows the change.
      await refresh()
      setStatusMessage(
        status === 'DELETED' ? t`Reply deleted.` : t`Reply restored.`,
      )
    },
    onError: () => setStatusMessage(failed),
  })

  if (!isReplyType(original.replyType)) return null
  const replyType = original.replyType
  // A cached GetReply may still hold the previous user's vote after logout.
  const ownVote = user ? original.ownVote : null

  const reasons: Array<ReplyFeedbackReason> | undefined = feedbacks.data?.map(
    (feedback) => ({
      id: feedback.id,
      vote: feedback.vote,
      comment: feedback.comment,
      createdAt: feedback.createdAt ?? '',
      user: feedback.user,
      reportHref:
        feedback.user && canReportAbuse(user?.id, feedback.user.id)
          ? getSpamReportUrl({
              itemType: 'articleReplyFeedback',
              itemId: `${articleId},${replyId}`,
              userId: feedback.user.id,
              pageUrl: pageUrl(),
            })
          : undefined,
    }),
  )

  const share = async () => {
    setStatusMessage(null)
    try {
      const result = await shareOrCopy(
        replyShareText({
          type: replyType,
          text: reply.text,
          reference: reply.reference,
          articleUrl: pageUrl(),
        }),
      )
      if (result === 'shared') setStatusMessage(t`Shared!`)
      if (result === 'copied') setStatusMessage(t`Copied to clipboard!`)
    } catch {
      setStatusMessage(failed)
    }
  }

  // A cached GetReply may still say so after logout; rumors-api would refuse.
  const canUpdateStatus = !!user && original.canUpdateStatus

  return (
    <div className="flex flex-col gap-spacing-12 md:gap-spacing-20">
      <div className="flex flex-col">
        <FactCheckReply
          variant="with-link"
          replyType={replyType}
          author={{
            name: author?.name ?? null,
            avatarUrl: author?.avatarUrl ?? null,
            avatarType: author?.avatarType ?? null,
            avatarData: author?.avatarData ?? null,
          }}
          text={reply.text ?? ''}
          createdAt={reply.createdAt ?? original.createdAt ?? ''}
          now={now}
          citationCount={reply.citationCount}
          citationCountCapped={reply.citationCountCapped}
          reference={reply.reference}
          hyperlinks={reply.hyperlinks}
          feedback={{
            positiveCount: original.positiveFeedbackCount,
            negativeCount: original.negativeFeedbackCount,
            ownVote:
              ownVote === 'UPVOTE' || ownVote === 'DOWNVOTE' ? ownVote : null,
            voteDisabled: deleted,
          }}
          onSubmitVote={async (input) => {
            await voteArticleReply({ data: { ...ids, ...input } })
            // Resolve once the page shows the new vote: FactCheckReply shows ownVote.
            await refresh(articleReplyFeedbacksQuery(ids).queryKey)
          }}
          reasons={{
            status:
              feedbacks.status === 'pending' ? 'loading' : feedbacks.status,
            feedbacks: reasons ?? [],
          }}
          onLoadReasons={() => {
            if (reasonsWanted) void feedbacks.refetch()
            else setReasonsWanted(true)
          }}
          onLoginRequired={user ? undefined : () => login(location.pathname)}
          onShare={deleted ? undefined : () => void share()}
          onReport={
            author && canReportAbuse(user?.id, author.id)
              ? () =>
                  window.open(
                    getSpamReportUrl({
                      itemType: 'reply',
                      itemId: replyId,
                      userId: author.id,
                      pageUrl: pageUrl(),
                    }),
                    '_blank',
                    'noopener,noreferrer',
                  )
              : undefined
          }
          // On one's own reply, in the flag button's place, as on /article/:id.
          deleteAction={
            canUpdateStatus && !deleted
              ? {
                  label: t`Delete this reply`,
                  disabled: updateStatus.isPending,
                  onClick: () => updateStatus.mutate('DELETED'),
                }
              : undefined
          }
        />
        {deleted && (
          // Not in rumors-site's layout: a strip inside the reply's frame.
          <div className="flex flex-col gap-spacing-12 border border-t-0 border-border-accent bg-surface-base px-spacing-20 pt-spacing-16 pb-spacing-20 md:flex-row md:items-center md:px-spacing-32 md:pb-spacing-24">
            <p className="text-type-body-m text-text-secondary">
              {t`Deleted by its author`}
            </p>
            {canUpdateStatus && (
              <Button
                variant="outline"
                size="sm"
                className="self-start md:self-auto"
                disabled={updateStatus.isPending}
                onClick={() => updateStatus.mutate('NORMAL')}
              >
                {t`Restore this reply`}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Always in the page, so a screen reader announces the text when it changes. */}
      <p
        role="status"
        className={cn(
          'text-type-body-s text-text-secondary',
          !statusMessage && 'sr-only',
        )}
      >
        {statusMessage}
      </p>

      <LicenseNotice />
    </div>
  )
}

/**
 * One message that uses the reply: ArticleCard, and under its counts who added the reply and
 * when, and how many other replies the message has (rumors-site's Infos).
 */
function ReplyUsageCard({
  usage,
  isOriginal,
  addedByAuthor,
  now,
}: {
  usage: ReplyUsageRow
  isOriginal: boolean
  /** The original, added by the reply's author, who is named above. */
  addedByAuthor: boolean
  now: string
}) {
  const { t } = useLingui()
  const locale = useLocale()
  const { article } = usage
  const created = new Date(usage.createdAt ?? '')
  const hasCreatedAt = !Number.isNaN(created.getTime())
  const otherReplyCount = Math.max(0, article.replyCount - 1)
  const editor = usage.user?.name || t`someone`

  const parts = [
    isOriginal && usage.status === 'DELETED' && (
      <span key="deleted">{t`Deleted by its author`}</span>
    ),
    !addedByAuthor && <span key="editor">{t`Added by ${editor}`}</span>,
    hasCreatedAt && (
      <span key="time">
        <Trans>
          Replied{' '}
          <time
            dateTime={created.toISOString()}
            title={formatDateTime(created, locale)}
          >
            {formatDate(created, new Date(now), locale)}
          </time>
        </Trans>
      </span>
    ),
    otherReplyCount > 0 && (
      <span key="others">
        <Plural
          value={otherReplyCount}
          one="# other reply"
          other="# other replies"
        />
      </span>
    ),
  ].filter(Boolean)

  return (
    <ArticleCard
      articleType={article.articleType}
      text={article.text ?? ''}
      // Only IMAGE: for VIDEO it is still the whole video until rumors-api#326, and AUDIO has
      // none.
      thumbnailUrl={
        article.articleType === 'IMAGE' ? (article.attachmentUrl ?? null) : null
      }
      replyRequestCount={article.replyRequestCount ?? 0}
      createdAt={article.createdAt ?? ''}
      now={now}
      href={`/article/${encodeURIComponent(article.id)}`}
      info={parts.flatMap((part, i) => (i > 0 ? ['｜', part] : [part]))}
      // In a list with gaps, not stacked on replies as on /replies: a whole frame.
      className="rounded-radius-10 border border-border-control"
    />
  )
}
