// @vitest-environment jsdom
// Every page that adds to the viewer's contributions makes their calendar load again, through the
// real pages, router and query cache.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { I18nProvider } from '@lingui/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRouteWithContext,
  createRouter,
} from '@tanstack/react-router'
import type { I18n } from '@lingui/core'
import { getI18n } from '@/lib/i18n/i18n'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/adkUser', () => ({
  resolveAdkUserIdOrThrow: () => Promise.resolve('u1'),
}))
vi.mock('@/lib/pageOrigin', () => ({ getPageOrigin: () => 'https://test' }))
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { id: 'u1', name: 'Alice' }, login: vi.fn() }),
}))

const { cofactsExec } = await import('@/server/cofacts.server')
const { userContributionsQuery } = await import('../(lists)/-user.functions')
const { ReplyVotes } = await import('@/components/ReplyVotes')
const { Route: Article } = await import('../article.$id/index')
const { Route: NewReply } = await import('../article.$id/reply.new')
const { Route: Reply } = await import('../reply.$id/index')
const { Route: ReportCheck } = await import('../report/check')
const exec = vi.mocked(cofactsExec)

const article = {
  id: 'a1',
  text: 'A message',
  articleType: 'TEXT',
  status: 'NORMAL',
  createdAt: '2026-12-01T00:00:00Z',
  replyRequestCount: 1,
  hyperlinks: [],
  articleCategories: [],
  user: { id: 'u2' },
  replyRequests: [],
  articleReplies: [
    {
      replyId: 'r1',
      replyType: 'RUMOR',
      status: 'NORMAL',
      createdAt: '2026-12-01T00:00:00Z',
      canUpdateStatus: false,
      positiveFeedbackCount: 3,
      negativeFeedbackCount: 0,
      ownVote: null,
      user: { id: 'u2', name: 'Bob' },
      reply: { id: 'r1', text: 'Not so', hyperlinks: [], articleReplies: [] },
    },
  ],
}

const answers: Record<string, unknown> = {
  GetArticle: { GetArticle: article },
  GetArticleStats: { GetArticle: null },
  GetArticleToReply: { GetArticle: article },
  GetReply: {
    GetReply: {
      id: 'r1',
      text: 'Not so',
      createdAt: '2026-12-01T00:00:00Z',
      user: { id: 'u2', name: 'Bob' },
      hyperlinks: [],
      articleReplies: [
        {
          ...article.articleReplies[0],
          articleId: 'a1',
          article: { ...article, replyCount: 1 },
        },
      ],
      similarReplies: { edges: [] },
    },
    GetUser: { id: 'u1' },
  },
  CreateReply: { CreateReply: { id: 'r2' } },
  SaveReplyRequest: { CreateOrUpdateReplyRequest: { id: 'a1' } },
  CreateArticleReport: { CreateArticle: { id: 'a2' } },
  VoteArticleReply: { CreateOrUpdateArticleReplyFeedback: {} },
  VoteOnReply: {
    CreateOrUpdateArticleReplyFeedback: {
      positiveFeedbackCount: 4,
      negativeFeedbackCount: 0,
      ownVote: 'UPVOTE',
    },
  },
  SearchSuspiciousMessages: { ListArticles: { edges: [] } },
}

let i18n: I18n
let queryClient: QueryClient
beforeAll(async () => {
  i18n = await getI18n('zh-TW')
  window.scrollTo = () => {}
  // jsdom has neither.
  for (const name of ['ResizeObserver', 'IntersectionObserver'])
    vi.stubGlobal(
      name,
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
})
beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  for (const id of ['u1', 'u2'])
    queryClient.setQueryData(userContributionsQuery(id).queryKey, {
      contributions: [],
      now: '2026-12-31T00:00:00Z',
    })
  exec.mockReset()
  exec.mockImplementation(((document: {
    definitions: Array<{ name: { value: string } }>
  }) => {
    const operation = document.definitions[0]?.name.value ?? ''
    // The pages do without anything else, such as the related messages.
    return operation in answers
      ? Promise.resolve(answers[operation])
      : Promise.reject(new Error(`no answer for ${operation}`))
  }) as unknown as typeof cofactsExec)
})
afterEach(cleanup)

const isStale = (id: string) =>
  queryClient.getQueryState(userContributionsQuery(id).queryKey)?.isInvalidated

/** Alice's calendar loads again the next time it shows; other people's stay. */
async function expectOwnCalendarStale() {
  await waitFor(() => expect(isStale('u1')).toBe(true))
  expect(isStale('u2')).toBe(false)
}

function openPage(url: string, state?: object) {
  const root = createRootRouteWithContext<{
    queryClient: QueryClient
    locale: 'zh-TW'
  }>()()
  // Mounted as routeTree.gen.ts does, without the rest of the site.
  const mount = (route: object, path: string) =>
    (route as { update: (options: object) => never }).update({
      id: path,
      path,
      getParentRoute: () => root,
    })
  const history = createMemoryHistory({ initialEntries: ['/'] })
  history.replace(url, state)
  const router = createRouter({
    routeTree: root.addChildren([
      mount(Article, '/article/$id/'),
      mount(NewReply, '/article/$id/reply/new'),
      mount(Reply, '/reply/$id/'),
      mount(ReportCheck, '/report/check'),
    ]),
    context: { queryClient, locale: 'zh-TW' },
    history,
    defaultNotFoundComponent: () => <p>not found</p>,
  })
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>
    </I18nProvider>,
  )
}

describe("the viewer's contribution calendar loads again after", () => {
  it('a new reply', async () => {
    openPage('/article/a1/reply/new')
    fireEvent.change(await screen.findByLabelText('回應內文'), {
      target: { value: 'Out of scope' },
    })
    expect(isStale('u1')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /送出/ }))
    await expectOwnCalendarStale()
  })

  it('a 補充 on a message', async () => {
    openPage('/article/a1')
    const field = await screen.findByRole('textbox')
    fireEvent.change(field, { target: { value: '補'.repeat(80) } })
    expect(isStale('u1')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    await expectOwnCalendarStale()
  })

  it.each(['/article/a1', '/reply/r1'])('a vote on %s', async (url) => {
    openPage(url)
    fireEvent.click(await screen.findByRole('button', { name: /^有幫助\s*3$/ }))
    const buttons = await screen.findAllByRole('button', { name: '送出' })
    expect(isStale('u1')).toBe(false)
    fireEvent.click(buttons.at(-1)!)
    await expectOwnCalendarStale()
  })

  it('a vote in a list', async () => {
    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <ReplyVotes
            articleId="a1"
            reply={
              {
                id: 'r1',
                authorId: 'u2',
                positiveCount: 3,
                negativeCount: 0,
                ownVote: null,
              } as Parameters<typeof ReplyVotes>[0]['reply']
            }
          />
        </QueryClientProvider>
      </I18nProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: /^有幫助\s*3$/ }))
    fireEvent.click(await screen.findByRole('button', { name: '送出' }))
    await expectOwnCalendarStale()
  })

  it('a reported message', async () => {
    // Nothing found: the page files the message by itself.
    openPage('/report/check', { url: 'https://example.com/' })
    await expectOwnCalendarStale()
  })
})
