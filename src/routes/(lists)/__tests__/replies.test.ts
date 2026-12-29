import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/visitor.server', () => ({ getVisitorId: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { getVisitorId } = await import('@/server/visitor.server')
const {
  listReplies,
  countReplies,
  repliesQuery,
  PAGE_SIZE,
  REPLIES_PER_MESSAGE,
} = await import('../replies')
const { withReportLinks } = await import('../-components/ReplyVotes')
const { QueryClient } = await import('@tanstack/react-query')
const { articleReplyVoteQuery, writeArticleReplyVote } =
  await import('@/lib/articleReplyVote')

const exec = vi.mocked(cofactsExec)
const visitor = vi.mocked(getVisitorId)

const articleReply = (replyId: string, ownVote: string | null = null) => ({
  createdAt: '2026-12-02T00:00:00Z',
  userId: 'author-1',
  positiveFeedbackCount: 3,
  negativeFeedbackCount: 1,
  ownVote,
  user: {
    name: 'editor',
    avatarUrl: null,
    avatarType: 'OpenPeeps',
    avatarData: null,
    level: 4,
  },
  reply: {
    id: replyId,
    type: 'RUMOR',
    text: `reply ${replyId}`,
    articleReplies: [
      { status: 'NORMAL' },
      { status: 'NORMAL' },
      { status: 'DELETED' },
    ],
  },
})

const node = (
  id: string,
  {
    articleType = 'TEXT',
    articleReplies = [articleReply(`${id}-r`)],
  }: {
    articleType?: string
    articleReplies?: Array<unknown>
  } = {},
) => ({
  cursor: `cursor-${id}`,
  node: {
    id,
    text: `text ${id}`,
    articleType,
    createdAt: '2026-12-01T00:00:00Z',
    replyRequestCount: null,
    attachmentUrl: `https://example.com/${id}.jpg`,
    articleReplies,
  },
})

beforeEach(() => {
  exec.mockReset()
  visitor.mockReset()
})

describe('listReplies', () => {
  it('parses whatever search it is given, so a bad value falls back to its default', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 0, edges: [] } })
    await listReplies({
      data: { search: { sort: 'bogus', status: 'no-reply' }, after: 3 },
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { replyCount: { GTE: 1 } },
      orderBy: [{ lastRepliedAt: 'DESC' }],
      after: undefined,
      first: PAGE_SIZE,
    })
  })

  it('reads the visitor only when a status needs it', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 0, edges: [] } })
    await listReplies({ data: { search: { status: 'asked-once' } } })
    expect(visitor).not.toHaveBeenCalled()

    visitor.mockResolvedValue('u1')
    await listReplies({ data: { search: { status: 'replied-by-me' } } })
    expect(exec).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        filter: {
          replyCount: { GTE: 1 },
          articleRepliesFrom: { userId: 'u1', exists: true },
        },
      }),
    )
  })

  it('gives each message its replies, with who wrote them and how often they are used', async () => {
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 1,
        edges: [node('a', { articleType: 'IMAGE' })],
      },
    })
    const page = await listReplies({ data: { search: {} } })
    expect(page.items[0]).toMatchObject({
      id: 'a',
      thumbnailUrl: 'https://example.com/a.jpg',
      replyRequestCount: 0,
      replies: [
        {
          id: 'a-r',
          replyType: 'RUMOR',
          text: 'reply a-r',
          createdAt: '2026-12-02T00:00:00Z',
          citationCount: 2,
          citationCountCapped: false,
          positiveCount: 3,
          negativeCount: 1,
          ownVote: null,
          authorId: 'author-1',
          author: { name: 'editor', avatarType: 'OpenPeeps', level: 4 },
        },
      ],
    })
  })

  it('says the count may be short when rumors-api returned its maximum of 10 links', async () => {
    const used = articleReply('used')
    const reply = {
      ...used,
      reply: {
        ...used.reply,
        articleReplies: [
          ...Array.from({ length: 9 }, () => ({ status: 'NORMAL' })),
          { status: 'DELETED' },
        ],
      },
    }
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 1,
        edges: [node('a', { articleReplies: [reply] })],
      },
    })
    const page = await listReplies({ data: { search: {} } })
    expect(page.items[0]?.replies[0]).toMatchObject({
      citationCount: 9,
      citationCountCapped: true,
    })
  })

  it(`shows at most ${REPLIES_PER_MESSAGE} replies, and skips one whose reply is gone`, async () => {
    const many = Array.from({ length: 7 }, (_, i) => articleReply(`r${i}`))
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 1,
        edges: [
          node('a', {
            articleReplies: [{ ...articleReply('x'), reply: null }, ...many],
          }),
        ],
      },
    })
    const page = await listReplies({ data: { search: {} } })
    expect(page.items[0]?.replies.map((r: { id: string }) => r.id)).toEqual([
      'r0',
      'r1',
      'r2',
      'r3',
      'r4',
    ])
  })

  it('passes on the thumbnail of a video, or null before it has one, and stops after a short page', async () => {
    const pending = node('b', { articleType: 'VIDEO' })
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 2,
        edges: [
          node('a', { articleType: 'VIDEO' }),
          { ...pending, node: { ...pending.node, attachmentUrl: null } },
        ],
      },
    })
    const page = await listReplies({ data: { search: {} } })
    expect(page.items.map((i) => i.thumbnailUrl)).toEqual([
      'https://example.com/a.jpg',
      null,
    ])
    expect(page.nextCursor).toBeUndefined()
  })

  it('a full page gives the last cursor for 查看更多', async () => {
    const edges = Array.from({ length: PAGE_SIZE }, (_, i) => node(String(i)))
    exec.mockResolvedValue({ ListArticles: { totalCount: 99, edges } })
    const page = await listReplies({ data: { search: {}, after: 'c0' } })
    expect(page.nextCursor).toBe(`cursor-${PAGE_SIZE - 1}`)
    expect(exec).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ after: 'c0', first: PAGE_SIZE }),
    )
  })
})

describe('countReplies', () => {
  it('counts with the same filter', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 23 } })
    await expect(
      countReplies({ data: { search: { period: '7d' } } }),
    ).resolves.toBe(23)
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { replyCount: { GTE: 1 }, repliedAt: { GTE: 'now+8h-7d/d-8h' } },
    })
  })
})

describe("the user's vote", () => {
  it('keeps UPVOTE and DOWNVOTE, and reads anything else as no vote', async () => {
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 1,
        edges: [
          node('a', {
            articleReplies: [
              articleReply('up', 'UPVOTE'),
              articleReply('down', 'DOWNVOTE'),
              articleReply('neutral', 'NEUTRAL'),
            ],
          }),
        ],
      },
    })
    const page = await listReplies({ data: { search: {} } })
    expect(
      page.items[0]?.replies.map((r: { ownVote: unknown }) => r.ownVote),
    ).toEqual(['UPVOTE', 'DOWNVOTE', null])
  })

  describe("each reply's votes, kept apart from the lists", () => {
    // A list request rumors-api has not answered yet.
    function pendingList() {
      let answer: (edges: Array<unknown>) => void = () => {}
      exec.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = (edges) =>
            resolve({ ListArticles: { totalCount: edges.length, edges } })
        }) as never,
      )
      return (edges: Array<unknown>) => answer(edges)
    }
    const votesOf = (
      queryClient: InstanceType<typeof QueryClient>,
      articleId: string,
      replyId: string,
    ) =>
      queryClient.getQueryData(
        articleReplyVoteQuery({ articleId, replyId }).queryKey,
      )
    const saved = {
      positiveCount: 4,
      negativeCount: 1,
      ownVote: 'UPVOTE' as const,
    }

    // In the browser, where lists seed the votes. A test that needs the server stubs it again.
    beforeEach(() => {
      vi.stubGlobal('window', {})
    })
    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })

    it('a list loaded on the server seeds nothing, so the HTML carries the votes once', async () => {
      vi.stubGlobal('window', undefined)
      exec.mockResolvedValue({
        ListArticles: { totalCount: 1, edges: [node('a')] },
      })
      const queryClient = new QueryClient()
      await queryClient.fetchInfiniteQuery(repliesQuery({} as never))

      expect(votesOf(queryClient, 'a', 'a-r')).toBeUndefined()
    })

    it('a loaded list seeds the votes of every reply it shows', async () => {
      exec.mockResolvedValue({
        ListArticles: {
          totalCount: 2,
          edges: [
            node('a', {
              articleReplies: [
                articleReply('r1', 'DOWNVOTE'),
                articleReply('r2'),
              ],
            }),
            node('b', { articleReplies: [articleReply('r1')] }),
          ],
        },
      })
      const queryClient = new QueryClient()
      await queryClient.fetchInfiniteQuery(repliesQuery({} as never))

      expect(votesOf(queryClient, 'a', 'r1')).toEqual({
        positiveCount: 3,
        negativeCount: 1,
        ownVote: 'DOWNVOTE',
      })
      expect(votesOf(queryClient, 'a', 'r2')).toMatchObject({ ownVote: null })
      expect(votesOf(queryClient, 'b', 'r1')).toMatchObject({ ownVote: null })
    })

    it('a vote saved while a list loads for the first time does not fail that load', async () => {
      const answer = pendingList()
      const queryClient = new QueryClient()
      const load = queryClient.ensureInfiniteQueryData(
        repliesQuery({} as never),
      )

      writeArticleReplyVote(
        queryClient,
        { articleId: 'a', replyId: 'a-r' },
        saved,
      )
      answer([node('a')])

      await expect(load).resolves.toMatchObject({
        pages: [{ items: [{ id: 'a' }] }],
      })
    })

    it('a list answered after a vote, but asked before it, does not undo the vote', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(1_000)
      const answer = pendingList()
      const queryClient = new QueryClient()
      const load = queryClient.fetchInfiniteQuery(repliesQuery({} as never))

      vi.setSystemTime(2_000)
      writeArticleReplyVote(
        queryClient,
        { articleId: 'a', replyId: 'a-r' },
        saved,
      )
      answer([node('a')])
      await load

      expect(votesOf(queryClient, 'a', 'a-r')).toEqual(saved)
    })

    it('a list asked after the vote updates it, with votes others left since', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(1_000)
      const queryClient = new QueryClient()
      writeArticleReplyVote(
        queryClient,
        { articleId: 'a', replyId: 'a-r' },
        saved,
      )

      vi.setSystemTime(2_000)
      exec.mockResolvedValue({
        ListArticles: { totalCount: 1, edges: [node('a')] },
      })
      await queryClient.fetchInfiniteQuery(repliesQuery({} as never))

      expect(votesOf(queryClient, 'a', 'a-r')).toEqual({
        positiveCount: 3,
        negativeCount: 1,
        ownVote: null,
      })
    })
  })

  it('withReportLinks gives a 檢舉 link to a logged-in viewer, never on their own reason', () => {
    const reason = (id: string, userId: string | null) => ({
      id,
      vote: 'DOWNVOTE' as const,
      comment: '來源不足',
      createdAt: '2026-12-01T00:00:00Z',
      userId,
      user: null,
    })
    const feedbacks = [
      reason('f1', 'u-other'),
      reason('f2', 'u-me'),
      reason('f3', null),
    ]
    const where = {
      articleId: 'a1',
      replyId: 'r1',
      url: 'https://cofacts.tw/replies',
    }

    const loggedIn = withReportLinks(feedbacks, { ...where, viewerId: 'u-me' })
    const href = new URL(loggedIn[0]?.reportHref ?? '')
    expect(JSON.parse(href.searchParams.get('entry.1302713624')!)).toEqual({
      userId: 'u-other',
      itemId: 'a1,r1',
      url: 'https://cofacts.tw/replies',
    })
    expect(loggedIn[1]).not.toHaveProperty('reportHref')
    expect(loggedIn[2]).not.toHaveProperty('reportHref')

    const loggedOut = withReportLinks(feedbacks, {
      ...where,
      viewerId: undefined,
    })
    expect(loggedOut.some((f) => 'reportHref' in f)).toBe(false)
  })
})
