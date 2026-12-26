import { describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { listLandingArticles } = await import('../-articles.functions')

const exec = vi.mocked(cofactsExec)

const video = (id: string, attachmentUrl: string | null) => ({
  cursor: `cursor-${id}`,
  node: {
    id,
    text: `text ${id}`,
    articleType: 'VIDEO',
    createdAt: '2026-12-01T00:00:00Z',
    replyCount: 0,
    replyRequestCount: 3,
    attachmentUrl,
  },
})

describe('listLandingArticles', () => {
  it('passes on the thumbnail of a video, or null before it has one', async () => {
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 2,
        edges: [video('a', 'https://example.com/a.jpg'), video('b', null)],
      },
    })
    const { items } = await listLandingArticles()
    expect(items.map((i) => i.thumbnailUrl)).toEqual([
      'https://example.com/a.jpg',
      null,
    ])
  })
})
