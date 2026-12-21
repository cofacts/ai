import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/visitor.server', () => ({ getVisitorId: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { getVisitorId } = await import('@/server/visitor.server')
const { listReplies, countReplies, PAGE_SIZE, REPLIES_PER_MESSAGE } =
  await import('../replies')

const exec = vi.mocked(cofactsExec)
const visitor = vi.mocked(getVisitorId)

const articleReply = (replyId: string) => ({
  createdAt: '2026-12-02T00:00:00Z',
  positiveFeedbackCount: 3,
  negativeFeedbackCount: 1,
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
    expect(page.items[0]?.replies.map((r) => r.id)).toEqual([
      'r0',
      'r1',
      'r2',
      'r3',
      'r4',
    ])
  })

  it('keeps thumbnails only for images, and stops after a short page', async () => {
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 2,
        edges: [node('a', { articleType: 'VIDEO' })],
      },
    })
    const page = await listReplies({ data: { search: {} } })
    expect(page.items[0]?.thumbnailUrl).toBeNull()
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
