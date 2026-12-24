import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({
  cofactsExec: vi.fn(() =>
    Promise.resolve({ ListArticles: { totalCount: 0, edges: [] } }),
  ),
}))
vi.mock('@/server/visitor.server', () => ({ getVisitorId: vi.fn() }))

const routes = {
  '/articles': (await import('@/routes/(lists)/articles')).Route,
  '/replies': (await import('@/routes/(lists)/replies')).Route,
  '/hoax-for-you': (await import('@/routes/(lists)/hoax-for-you')).Route,
  '/search': (await import('@/routes/(lists)/search')).Route,
  '/report': (await import('@/routes/report/index')).Route,
}

/** The page's <title> and description, from its loader and head() as the router calls them. */
async function pageMeta(path: keyof typeof routes, locale: string) {
  const { loader, head } = routes[path].options as unknown as {
    loader: (args: object) => Promise<unknown>
    head: (args: object) => {
      meta: Array<{ title?: string; name?: string; content?: string }>
    }
  }
  const context = { queryClient: new QueryClient(), locale }
  const { meta } = head({ loaderData: await loader({ context, deps: {} }) })
  return {
    title: meta.find((m) => m.title)?.title,
    description: meta.find((m) => m.name === 'description')?.content,
  }
}

describe('page titles', () => {
  it.each([
    ['/articles', 'zh-TW', '可疑訊息 | Cofacts 真的假的'],
    ['/articles', 'en', 'Dubious Messages | Cofacts'],
    ['/articles', 'ja', '怪しい情報 | Cofacts'],
    ['/replies', 'zh-TW', '最新查核訊息 | Cofacts 真的假的'],
    ['/replies', 'en', 'Latest replies | Cofacts'],
    ['/replies', 'ja', '最新のリプライ | Cofacts'],
    ['/hoax-for-you', 'zh-TW', '等你來答 | Cofacts 真的假的'],
    ['/hoax-for-you', 'en', 'Hoax for you | Cofacts'],
    ['/hoax-for-you', 'ja', 'リプライしてみましょう | Cofacts'],
    ['/search', 'zh-TW', '搜尋 | Cofacts 真的假的'],
    ['/search', 'en', 'Search | Cofacts'],
    ['/search', 'ja', '検索 | Cofacts'],
    ['/report', 'zh-TW', '回報可疑訊息 | Cofacts 真的假的'],
    ['/report', 'en', 'Report a suspicious message | Cofacts'],
    ['/report', 'ja', '怪しい情報を報告 | Cofacts'],
  ] as const)('%s in %s is %s', async (path, locale, title) => {
    expect((await pageMeta(path, locale)).title).toBe(title)
  })

  it('describes the page in the same language', async () => {
    expect((await pageMeta('/articles', 'zh-TW')).description).toBe(
      'Cofacts 真的假的：網友回報的可疑訊息，以及志工編輯的查核回應。',
    )
    expect((await pageMeta('/articles', 'en')).description).toMatch(
      /^Suspicious messages people reported/,
    )
  })
})
