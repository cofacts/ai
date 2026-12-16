import { afterEach, describe, expect, test, vi } from 'vitest'

import { getArticleViewTrend } from '../index'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
// Built with createIsomorphicFn, which the mock above doesn't have.
vi.mock('@/lib/pageOrigin', () => ({ getPageOrigin: vi.fn() }))

const mockedExec = vi.mocked(cofactsExec)

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('getArticleViewTrend', () => {
  test("counts 30 days back from the server's today in Taipei", async () => {
    vi.useFakeTimers({
      now: new Date('2026-12-13T17:00:00Z'),
      toFake: ['Date'],
    })
    mockedExec.mockResolvedValueOnce({
      GetArticle: {
        stats: [
          {
            date: '2026-12-13T16:00:00.000Z',
            webVisit: 3,
            lineVisit: 1,
            liffVisit: 2,
            liff: [{ source: 'meiyu', visit: 2 }],
          },
        ],
      },
    })
    const trend = await getArticleViewTrend({ data: 'a1' })
    expect(mockedExec.mock.calls[0]?.[1]).toEqual({ id: 'a1' })
    expect(trend?.days).toHaveLength(30)
    expect(trend?.days.at(-1)).toMatchObject({
      date: '2026-12-14',
      webVisits: 3,
      lineVisits: 3,
    })
  })

  test('returns null and logs when rumors-api fails, so the page still loads', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('analytics down')
    mockedExec.mockRejectedValueOnce(failure)
    await expect(getArticleViewTrend({ data: 'a1' })).resolves.toBeNull()
    expect(log).toHaveBeenCalledWith('GetArticleStats failed', failure)
  })

  test('an unknown article has no visits; the page itself answers 404', async () => {
    mockedExec.mockResolvedValueOnce({ GetArticle: null })
    const trend = await getArticleViewTrend({ data: 'nope' })
    expect(trend).toMatchObject({ webTotal: 0, lineTotal: 0 })
  })
})
