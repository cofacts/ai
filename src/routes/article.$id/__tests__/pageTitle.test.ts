import { describe, expect, it, vi } from 'vitest'

import { Route as ArticleRoute } from '../index'
import { Route as NewReplyRoute } from '../reply.new'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/adkUser', () => ({ resolveAdkUserIdOrThrow: vi.fn() }))
vi.mock('@/lib/pageOrigin', () => ({
  getPageOrigin: () => 'https://example.test',
}))

const ARTICLE = {
  text: '喝溫開水可以預防新冠肺炎',
  status: 'NORMAL',
  replyRequestCount: 1,
  articleReplies: [],
}

/** The page's head tags, from its loader and head() as the router calls them. */
async function headTags(
  route: typeof ArticleRoute | typeof NewReplyRoute,
  locale: string,
) {
  const { loader, head } = route.options as unknown as {
    loader: (args: object) => Promise<unknown>
    head: (args: object) => {
      meta: Array<{ title?: string; property?: string; content?: string }>
    }
  }
  const queryClient = {
    ensureQueryData: () => Promise.resolve({ GetArticle: ARTICLE }),
  }
  const loaderData = await loader({
    params: { id: 'abc' },
    context: { queryClient, locale },
  })
  return head({ loaderData }).meta
}

describe('titles under /article/:id', () => {
  it.each([
    ['zh-TW', '喝溫開水可以預防新冠肺炎 | Cofacts 真的假的'],
    ['en', '喝溫開水可以預防新冠肺炎 | Cofacts'],
    ['ja', '喝溫開水可以預防新冠肺炎 | Cofacts'],
  ])('the message page in %s is %s', async (locale, title) => {
    const meta = await headTags(ArticleRoute, locale)
    expect(meta.find((tag) => tag.title)?.title).toBe(title)
  })

  it('names the site the same way in og:site_name', async () => {
    const meta = await headTags(ArticleRoute, 'en')
    expect(meta).toContainEqual({
      property: 'og:site_name',
      content: 'Cofacts',
    })
  })

  it.each([
    ['zh-TW', '撰寫新回應 | Cofacts 真的假的'],
    ['en', 'Compose a new reply | Cofacts'],
    ['ja', '新規のリプライをする | Cofacts'],
  ])('the reply editor in %s is %s', async (locale, title) => {
    const meta = await headTags(NewReplyRoute, locale)
    expect(meta.find((tag) => tag.title)?.title).toBe(title)
  })
})
