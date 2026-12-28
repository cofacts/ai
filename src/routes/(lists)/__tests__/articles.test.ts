import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/visitor.server', () => ({ getVisitorId: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { getVisitorId } = await import('@/server/visitor.server')
const { listArticles, countArticles, PAGE_SIZE } = await import('../articles')

const exec = vi.mocked(cofactsExec)
const visitor = vi.mocked(getVisitorId)

const node = (
  id: string,
  articleType = 'TEXT',
  attachmentUrl: string | null = null,
) => ({
  cursor: `cursor-${id}`,
  node: {
    id,
    text: `text ${id}`,
    articleType,
    createdAt: '2026-12-01T00:00:00Z',
    replyCount: 1,
    replyRequestCount: null,
    attachmentUrl,
  },
})

beforeEach(() => {
  exec.mockReset()
  visitor.mockReset()
})

describe('listArticles', () => {
  it('parses whatever search it is given, so a bad value falls back to its default', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 0, edges: [] } })
    await listArticles({
      data: { search: { sort: 'bogus', status: 'asked-once' }, after: 3 },
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { replyRequestCount: { EQ: 1 } },
      orderBy: [{ lastRequestedAt: 'DESC' }],
      after: undefined,
      first: PAGE_SIZE,
    })
  })

  it('reads the visitor only when a status needs it', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 0, edges: [] } })
    await listArticles({ data: { search: { status: 'asked-once' } } })
    expect(visitor).not.toHaveBeenCalled()

    visitor.mockResolvedValue('u1')
    await listArticles({ data: { search: { status: 'replied-by-me' } } })
    expect(exec).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        filter: { articleRepliesFrom: { userId: 'u1', exists: true } },
      }),
    )
  })

  it('passes on the thumbnails of images and videos, and stops after a short page', async () => {
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 3,
        edges: [
          node('a', 'IMAGE', 'https://example.com/a.jpg'),
          node('b', 'VIDEO', 'https://example.com/b.jpg'),
          node('c', 'VIDEO'),
        ],
      },
    })
    const page = await listArticles({ data: { search: {} } })
    expect(page.items.map((i) => i.thumbnailUrl)).toEqual([
      'https://example.com/a.jpg',
      'https://example.com/b.jpg',
      null,
    ])
    expect(page.items[0]?.replyRequestCount).toBe(0)
    expect(page.nextCursor).toBeUndefined()
  })

  it('a full page gives the last cursor for 查看更多', async () => {
    const edges = Array.from({ length: PAGE_SIZE }, (_, i) => node(String(i)))
    exec.mockResolvedValue({ ListArticles: { totalCount: 99, edges } })
    const page = await listArticles({ data: { search: {}, after: 'c0' } })
    expect(page.nextCursor).toBe(`cursor-${PAGE_SIZE - 1}`)
    expect(exec).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ after: 'c0', first: PAGE_SIZE }),
    )
  })
})

describe('countArticles', () => {
  it('counts with the same filter', async () => {
    exec.mockResolvedValue({ ListArticles: { totalCount: 23 } })
    await expect(
      countArticles({ data: { search: { media: 'audio' } } }),
    ).resolves.toBe(23)
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { articleTypes: ['AUDIO'] },
    })
  })
})
