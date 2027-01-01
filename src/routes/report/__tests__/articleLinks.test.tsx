// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'

import { Route as OutcomeRoute } from '../$articleId'
import { Route as CheckRoute } from '../check'
import type { HistoryState } from '@tanstack/react-router'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/adkUser', () => ({ resolveAdkUserIdOrThrow: vi.fn() }))
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../-lib', () => ({ loadReportMeta: () => ({ meta: [] }) }))

afterEach(cleanup)

/** Opens a report page with the history state that the page before it leaves. */
function open(path: string, state: HistoryState) {
  const rootRoute = createRootRoute()
  const parent = { getParentRoute: () => rootRoute }
  const history = createMemoryHistory({ initialEntries: ['/'] })
  history.push(path, state)
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      CheckRoute.update({ ...parent, path: '/report/check' } as never),
      OutcomeRoute.update({ ...parent, path: '/report/$articleId' } as never),
    ]),
    history,
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
}

test('查看這則訊息 opens the candidate on this site', async () => {
  vi.mocked(cofactsExec).mockResolvedValue({
    ListArticles: {
      edges: [{ node: { id: 'a1', text: 'foo', articleType: 'TEXT' } }],
    },
  })
  open('/report/check', { url: 'https://example.com/' })

  const link = await screen.findByRole('link', { name: '查看這則訊息' })
  expect(link.getAttribute('href')).toBe('/article/a1')
})

test.each([
  ['created', '檢視回報的訊息'],
  ['matched', '我來動手查'],
] as const)('after "%s", %s opens it on this site', async (outcome, name) => {
  vi.mocked(cofactsExec).mockResolvedValue({
    GetArticle: { id: 'a1', replyRequestCount: 1, articleReplies: [] },
  })
  open('/report/a1', { outcome })

  const link = await screen.findByRole('link', { name })
  expect(link.getAttribute('href')).toBe('/article/a1')
})
