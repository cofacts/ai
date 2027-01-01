// What the two reply editors, /article/:id/reply/new and /article/:id/reply/existing, both load.

import { createServerFn } from '@tanstack/react-start'
import { queryOptions } from '@tanstack/react-query'

import type { GetArticleToReplyQuery } from '@/server/gql/graphql'
import { cofactsExec } from '@/server/cofacts.server'
import { graphql } from '@/server/gql'

const getArticleToReply = createServerFn({ method: 'GET' })
  .validator((id: string) => {
    if (typeof id !== 'string' || !id) throw new Error('id must be text')
    return id
  })
  .handler(({ data: id }) =>
    cofactsExec(
      graphql(`
        query GetArticleToReply($id: String!) {
          GetArticle(id: $id) {
            id
            text
            articleType
            attachmentUrl(variant: PREVIEW)
            thumbnailUrl: attachmentUrl(variant: THUMBNAIL)
            # Null until rumors-api has read the file. A video is measured as displayed.
            attachmentMetadata {
              width
              height
            }
            # Only for logged-in website users; null otherwise.
            originalAttachmentUrl: attachmentUrl(variant: ORIGINAL)
            hyperlinks {
              url
              title
              summary
              topImageUrl
            }
            articleReplies(statuses: [NORMAL]) {
              replyId
            }
            # Every reply ever added here: rumors-api refuses to add one again, even if deleted.
            usedReplies: articleReplies(statuses: [NORMAL, DELETED, BLOCKED]) {
              replyId
            }
          }
        }
      `),
      { id },
    ),
  )

export const articleToReplyQuery = (id: string) =>
  queryOptions({
    queryKey: ['GetArticleToReply', id],
    queryFn: () => getArticleToReply({ data: id }),
    staleTime: 60_000,
  })

export type ArticleToReply = NonNullable<GetArticleToReplyQuery['GetArticle']>
