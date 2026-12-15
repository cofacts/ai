import { expect, test, vi } from 'vitest'

import { ogImageVersion } from '../-lib'
import { Route } from '../index'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/lib/pageOrigin', () => ({
  getPageOrigin: () => 'https://example.test',
}))

// GetArticle also holds the replies their authors deleted; og.png asks for NORMAL only.
test('og:image leaves deleted replies out, so its ?v= matches og.png', async () => {
  const article = {
    text: '喝溫開水可以預防新冠肺炎',
    status: 'NORMAL',
    replyRequestCount: 3,
    articleReplies: [
      { replyType: 'RUMOR', status: 'NORMAL' },
      { replyType: 'NOT_RUMOR', status: 'DELETED' },
    ],
  }
  const loader = Route.options.loader as unknown as (ctx: object) => Promise<{
    imageUrl: string
    replyTypeCounts: Array<unknown>
  }>
  const data = await loader({
    params: { id: 'abc' },
    context: {
      queryClient: {
        ensureQueryData: () => Promise.resolve({ GetArticle: article }),
      },
    },
  })

  const version = ogImageVersion({
    status: 'NORMAL',
    replyTypes: ['RUMOR'],
    replyRequestCount: 3,
  })
  expect(data.imageUrl).toBe(
    `https://example.test/article/abc/og.png?v=${version}`,
  )
  expect(data.replyTypeCounts).toEqual([{ type: 'RUMOR', count: 1 }])
})
