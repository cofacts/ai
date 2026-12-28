import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/visitor.server', () => ({ getVisitorId: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { getVisitorId } = await import('@/server/visitor.server')
const {
  searchMessages,
  searchReplies,
  countSearch,
  searchRepliesQuery,
  MESSAGES_PAGE_SIZE,
  REPLIES_PAGE_SIZE,
} = await import('../search')
const { QueryClient } = await import('@tanstack/react-query')
const { articleReplyVoteQuery, writeArticleReplyVote } =
  await import('@/lib/articleReplyVote')

const exec = vi.mocked(cofactsExec)
const visitor = vi.mocked(getVisitorId)

const LIKE = { like: '疫苗 有毒', minimumShouldMatch: '1' }

const article = (id: string) => ({
  id,
  text: `text ${id}`,
  articleType: 'TEXT',
  createdAt: '2026-12-01T00:00:00Z',
  replyRequestCount: 3,
  attachmentUrl: null,
})

const replyEdge = (id: string, articleIds: Array<string>) => ({
  cursor: `cursor-${id}`,
  node: {
    id,
    type: 'RUMOR',
    text: `reply ${id}`,
    citations: articleIds.map(() => ({ status: 'NORMAL' })),
    articleReplies: articleIds.map((articleId) => ({
      createdAt: '2026-12-02T00:00:00Z',
      userId: 'author-1',
      ownVote: 'UPVOTE',
      positiveFeedbackCount: 4,
      negativeFeedbackCount: 1,
      user: {
        name: 'Editor',
        avatarUrl: null,
        avatarType: null,
        avatarData: null,
        level: 2,
      },
      article: article(articleId),
    })),
  },
})

beforeEach(() => {
  exec.mockReset()
  visitor.mockReset()
})

describe('searchMessages', () => {
  it('searches the cleaned keyword by words and meaning, best match first', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 0, edges: [] } })
    await searchMessages({
      data: {
        search: { q: ' 疫苗\n有毒 ', sort: 'most-requested', media: 'image' },
      },
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { moreLikeThis: { ...LIKE, like: '疫苗 有毒' }, embedding: {} },
      orderBy: [{ _score: 'DESC' }],
      after: undefined,
      first: MESSAGES_PAGE_SIZE,
    })
    // No filter about the visitor: nobody is asked for.
    expect(visitor).not.toHaveBeenCalled()
  })

  it('reads the visitor only for 我查核過的', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 0, edges: [] } })
    visitor.mockResolvedValue('u1')
    await searchMessages({
      data: { search: { q: '疫苗 有毒', status: 'replied-by-me' } },
    })
    expect(exec.mock.calls[0]?.[1]).toMatchObject({
      filter: { articleRepliesFrom: { userId: 'u1', exists: true } },
    })
  })
})

describe('thumbnails', () => {
  const VIDEO_THUMBNAIL = 'https://example.com/a.jpg'
  const video = (id: string, attachmentUrl: string | null) => ({
    ...article(id),
    articleType: 'VIDEO',
    attachmentUrl,
  })

  it('searchMessages passes on the thumbnail of a video, or null before it has one', async () => {
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 2,
        edges: [
          { cursor: 'c-a', node: video('a', VIDEO_THUMBNAIL) },
          { cursor: 'c-b', node: video('b', null) },
        ],
      },
    })
    const page = await searchMessages({ data: { search: { q: 'x' } } })
    expect(page.items.map((i) => i.thumbnailUrl)).toEqual([
      VIDEO_THUMBNAIL,
      null,
    ])
  })

  it('searchReplies passes on the thumbnail of the video a reply answers', async () => {
    const edge = replyEdge('r1', ['a1'])
    edge.node.articleReplies[0]!.article = video('a1', VIDEO_THUMBNAIL) as never
    exec.mockResolvedValue({ ListReplies: { totalCount: 1, edges: [edge] } })
    const page = await searchReplies({
      data: { search: { q: 'x', type: 'replies' } },
    })
    expect(page.items[0]?.thumbnailUrl).toBe(VIDEO_THUMBNAIL)
  })
})

describe('searchReplies', () => {
  it('lists each reply under the first message it answers, keyed by the reply', async () => {
    exec.mockResolvedValue({
      ListReplies: {
        totalCount: 3,
        edges: [
          replyEdge('r1', ['a1', 'a2']),
          replyEdge('r2', []),
          replyEdge('r3', ['a1']),
        ],
      },
    })
    const result = await searchReplies({
      data: { search: { q: '疫苗 有毒', type: 'replies' } },
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { moreLikeThis: LIKE },
      orderBy: [{ _score: 'DESC' }],
      after: undefined,
      first: REPLIES_PAGE_SIZE,
    })
    // r2 is used by no message, so there is nothing to show it under.
    expect(result.items.map((i) => [i.id, i.listKey])).toEqual([
      ['a1', 'r1'],
      ['a1', 'r3'],
    ])
    expect(result.items[0]?.replies).toEqual([
      expect.objectContaining({
        id: 'r1',
        replyType: 'RUMOR',
        citationCount: 2,
        citationCountCapped: false,
        positiveCount: 4,
        negativeCount: 1,
        authorId: 'author-1',
        ownVote: 'UPVOTE',
      }),
    ])
    expect(result.nextCursor).toBeUndefined()
  })

  it('a full page gives the last cursor for 查看更多', async () => {
    const edges = Array.from({ length: REPLIES_PAGE_SIZE }, (_, i) =>
      replyEdge(String(i), ['a']),
    )
    exec.mockResolvedValue({ ListReplies: { totalCount: 99, edges } })
    const page = await searchReplies({
      data: { search: { q: 'x', type: 'replies' }, after: 'c0' },
    })
    expect(page.nextCursor).toBe(`cursor-${REPLIES_PAGE_SIZE - 1}`)
  })

  it('我查核過的 asks for the visitor’s own replies only when logged in', async () => {
    exec.mockResolvedValue({ ListReplies: { totalCount: 0, edges: [] } })
    const search = { q: 'x', type: 'replies', status: 'replied-by-me' }

    visitor.mockResolvedValue('u1')
    await searchReplies({ data: { search } })
    expect(exec.mock.calls[0]?.[1]).toMatchObject({
      filter: { selfOnly: true },
    })

    visitor.mockResolvedValue(undefined)
    await searchReplies({ data: { search } })
    expect(exec.mock.calls[1]?.[1]).not.toMatchObject({
      filter: { selfOnly: true },
    })
  })
})

describe('searchRepliesQuery', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('a loaded list replaces votes cached earlier', async () => {
    // Lists seed the votes only in the browser.
    vi.stubGlobal('window', {})
    exec.mockResolvedValue({
      ListReplies: { totalCount: 1, edges: [replyEdge('r1', ['a1'])] },
    })
    const queryClient = new QueryClient()
    const { queryKey } = articleReplyVoteQuery({
      articleId: 'a1',
      replyId: 'r1',
    })
    writeArticleReplyVote(
      queryClient,
      { articleId: 'a1', replyId: 'r1' },
      { positiveCount: 1, negativeCount: 0, ownVote: null },
    )
    // The list is asked for after that vote was cached.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1_000 })
    await queryClient.fetchInfiniteQuery(
      searchRepliesQuery({ q: 'x', type: 'replies' } as never),
    )
    vi.useRealTimers()

    expect(queryClient.getQueryData(queryKey)).toEqual({
      positiveCount: 4,
      negativeCount: 1,
      ownVote: 'UPVOTE',
    })
  })
})

describe('countSearch', () => {
  it('counts messages or replies with the same filter as the list', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 23 } })
    await expect(
      countSearch({ data: { search: { q: '疫苗 有毒' } } }),
    ).resolves.toBe(23)
    expect(exec).toHaveBeenLastCalledWith(expect.anything(), {
      filter: { moreLikeThis: LIKE, embedding: {} },
    })

    exec.mockResolvedValue({ ListReplies: { totalCount: 7 } })
    await expect(
      countSearch({ data: { search: { q: '疫苗 有毒', type: 'replies' } } }),
    ).resolves.toBe(7)
    expect(exec).toHaveBeenLastCalledWith(expect.anything(), {
      filter: { moreLikeThis: LIKE },
    })
  })
})
