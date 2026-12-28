import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { listHoaxForYou, countHoaxForYou, asListSearch, PAGE_SIZE } =
  await import('../hoax-for-you')
const { articleListDefaults, hoaxForYouSearchSchema } =
  await import('@/lib/search-params')

const exec = vi.mocked(cofactsExec)

const FIXED = {
  replyRequestCount: { GTE: 2 },
  hasArticleReplyWithMorePositiveFeedback: false,
}

const node = (id: string) => ({
  cursor: `cursor-${id}`,
  node: {
    id,
    text: `text ${id}`,
    articleType: 'TEXT',
    createdAt: '2026-12-01T00:00:00Z',
    replyCount: 0,
    replyRequestCount: 2,
    attachmentUrl: null,
  },
})

beforeEach(() => exec.mockReset())

describe('listHoaxForYou', () => {
  it('keeps the fixed conditions and order whatever the search says', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 0, edges: [] } })
    await listHoaxForYou({
      data: {
        search: { status: 'asked-once', sort: 'most-requested', topic: 't1' },
        after: 3,
      },
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { ...FIXED, categoryIds: ['t1'] },
      orderBy: [{ lastRequestedAt: 'DESC' }],
      after: undefined,
      first: PAGE_SIZE,
    })
  })

  it('a full page gives the last cursor for 查看更多, a short one none', async () => {
    const edges = Array.from({ length: PAGE_SIZE }, (_, i) => node(String(i)))
    exec.mockResolvedValue({ ListArticles: { totalCount: 99, edges } })
    const full = await listHoaxForYou({ data: { search: {}, after: 'c0' } })
    expect(full.nextCursor).toBe(`cursor-${PAGE_SIZE - 1}`)

    exec.mockResolvedValue({
      ListArticles: { totalCount: 1, edges: [node('a')] },
    })
    const short = await listHoaxForYou({ data: { search: {} } })
    expect(short.nextCursor).toBeUndefined()
    expect(short.items[0]).toMatchObject({ id: 'a', replyRequestCount: 2 })
  })

  it('passes on the thumbnail of a video, or null before it has one', async () => {
    const video = (id: string, attachmentUrl: string | null) => {
      const { cursor, node: text } = node(id)
      return { cursor, node: { ...text, articleType: 'VIDEO', attachmentUrl } }
    }
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 2,
        edges: [video('a', 'https://example.com/a.jpg'), video('b', null)],
      },
    })
    const page = await listHoaxForYou({ data: { search: {} } })
    expect(page.items.map((i) => i.thumbnailUrl)).toEqual([
      'https://example.com/a.jpg',
      null,
    ])
  })
})

describe('asListSearch', () => {
  it('passes the filters only this page’s fields, not params it does not own', () => {
    // Route.useSearch() lays the parsed fields over the raw query, so a param the page does not
    // own, such as /articles' `status`, is still there as text.
    const search = {
      ...hoaxForYouSearchSchema.parse({ topic: 't1', period: '7d' }),
      status: 'asked-once',
      media: 'image',
      sort: 'most-requested',
    }
    expect(asListSearch(search)).toEqual({
      ...articleListDefaults,
      topic: ['t1'],
      period: '7d',
      from: undefined,
      to: undefined,
    })
  })
})

describe('countHoaxForYou', () => {
  it('counts with the same filter', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 23 } })
    await expect(
      countHoaxForYou({ data: { search: { period: '7d' } } }),
    ).resolves.toBe(23)
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { ...FIXED, createdAt: { GTE: expect.any(String) } },
    })
  })
})
