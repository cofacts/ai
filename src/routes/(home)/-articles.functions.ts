import { createServerFn } from '@tanstack/react-start'
import { queryOptions } from '@tanstack/react-query'

import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'

/** 大家都想知道: rumors-site's landing query, the 10 newest messages reported three times or more. */
export const listLandingArticles = createServerFn({ method: 'GET' }).handler(
  async () => {
    const now = new Date()
    const data = await cofactsExec(
      graphql(`
        query ListArticles(
          $filter: ListArticleFilter
          $orderBy: [ListArticleOrderBy]
          $after: String
          $first: Int
        ) {
          ListArticles(
            filter: $filter
            orderBy: $orderBy
            after: $after
            first: $first
          ) {
            totalCount
            edges {
              cursor
              node {
                id
                text
                articleType
                createdAt
                replyCount
                replyRequestCount
                attachmentUrl(variant: THUMBNAIL)
              }
            }
          }
        }
      `),
      // The same document as /articles' listArticles, so it needs no new codegen.
      {
        filter: { replyRequestCount: { GTE: 3 } },
        orderBy: [{ createdAt: 'DESC' }],
        first: 10,
      },
    )
    return {
      now: now.toISOString(),
      items: (data.ListArticles?.edges ?? []).map(({ node }) => ({
        id: node.id,
        text: node.text ?? '',
        articleType: node.articleType,
        createdAt: node.createdAt ?? '',
        replyCount: node.replyCount,
        replyRequestCount: node.replyRequestCount ?? 0,
        // Only IMAGE, as on /articles: VIDEO's thumbnail is the whole video until rumors-api#326.
        thumbnailUrl:
          node.articleType === 'IMAGE' ? (node.attachmentUrl ?? null) : null,
      })),
    }
  },
)

export type LandingArticles = Awaited<ReturnType<typeof listLandingArticles>>

export const landingArticlesQuery = queryOptions({
  queryKey: ['ListLandingArticles'],
  queryFn: () => listLandingArticles(),
  staleTime: 60_000,
  // One quick retry, then the section offers its own; the default three take 7 seconds.
  retry: 1,
})
