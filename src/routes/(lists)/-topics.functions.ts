import { createServerFn } from '@tanstack/react-start'
import { queryOptions } from '@tanstack/react-query'

import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'

/** 主題's choices on the list pages: rumors-api's categories. */
export const listTopics = createServerFn({ method: 'GET' }).handler(
  async () => {
    const data = await cofactsExec(
      graphql(`
        query ListTopics {
          ListCategories(first: 50) {
            edges {
              node {
                id
                title
              }
            }
          }
        }
      `),
    )
    return (data.ListCategories?.edges ?? []).map(({ node }) => ({
      id: node.id,
      title: node.title ?? '',
    }))
  },
)

export const topicsQuery = queryOptions({
  queryKey: ['ListTopics'],
  queryFn: () => listTopics(),
  // Topics change rarely.
  staleTime: 60 * 60_000,
})
