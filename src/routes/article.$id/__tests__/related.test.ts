import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { aiCheckHref, groupCooccurrences, newReplyHref } from '../-lib'
import { voteAiReply } from '../-related.functions'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@tanstack/react-start/server', () => ({ getCookie: vi.fn() }))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

describe('newReplyHref', () => {
  test('opens the editor of the message', () => {
    expect(newReplyHref('a/b')).toBe('/article/a%2Fb/reply/new')
  })
})

describe('aiCheckHref', () => {
  test('hands the message to the AI page', () => {
    expect(aiCheckHref('AVq-1')).toBe('/ai?article=AVq-1')
    expect(aiCheckHref('a&b')).toBe('/ai?article=a%26b')
  })
})

describe('groupCooccurrences', () => {
  const a = { id: 'a' }
  const b = { id: 'b' }
  const c = { id: 'c' }

  test('counts the same set of messages once, in any order, without the current one', () => {
    const groups = groupCooccurrences(
      [
        { createdAt: '2026-12-01T00:00:00Z', articles: [a, b] },
        { createdAt: '2026-12-03T00:00:00Z', articles: [b, a] },
        { createdAt: '2026-12-02T00:00:00Z', articles: [a, c] },
      ],
      'a',
    )
    expect(groups).toEqual([
      {
        key: 'a,b',
        articles: [b],
        count: 2,
        lastCooccurredAt: '2026-12-03T00:00:00Z',
      },
      {
        key: 'a,c',
        articles: [c],
        count: 1,
        lastCooccurredAt: '2026-12-02T00:00:00Z',
      },
    ])
  })

  test('puts the most recent first when the counts are equal', () => {
    const groups = groupCooccurrences(
      [
        { createdAt: '2026-12-01T00:00:00Z', articles: [a, b] },
        { createdAt: '2026-12-05T00:00:00Z', articles: [a, c] },
      ],
      'a',
    )
    expect(groups.map((group) => group.key)).toEqual(['a,c', 'a,b'])
  })

  test('leaves out a group that is only the current message', () => {
    expect(
      groupCooccurrences(
        [{ createdAt: '2026-12-01T00:00:00Z', articles: [a] }],
        'a',
      ),
    ).toEqual([])
  })
})

describe('voteAiReply', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('RUMORS_LANGFUSE_BASE_URL', 'https://langfuse.example')
    vi.stubEnv('RUMORS_LANGFUSE_PUBLIC_KEY', 'pk-lf-test')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    fetchMock.mockReset()
  })

  test("scores the reply's trace with the public key only", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ successes: [{}], errors: [] }), {
        status: 207,
      }),
    )
    await voteAiReply({
      data: {
        aiReplyId: 'r1',
        voterId: 'abc123',
        vote: -1,
        comment: '  太短 ',
      },
    })
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(String(url)).toBe('https://langfuse.example/api/public/ingestion')
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('pk-lf-test:').toString('base64')}`,
    )
    const { batch } = JSON.parse(init.body as string)
    expect(batch[0]).toMatchObject({
      type: 'score-create',
      body: {
        id: 'r1__abc123',
        traceId: 'r1',
        name: 'user-feedback',
        value: -1,
        comment: '太短',
      },
    })
  })

  test('fails when Langfuse rejects the score', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ successes: [], errors: [{ id: 'x' }] }), {
        status: 207,
      }),
    )
    await expect(
      voteAiReply({ data: { aiReplyId: 'r1', voterId: 'abc', vote: 1 } }),
    ).rejects.toThrow()
  })

  test('is off without the key', async () => {
    vi.stubEnv('RUMORS_LANGFUSE_PUBLIC_KEY', '')
    await expect(
      voteAiReply({ data: { aiReplyId: 'r1', voterId: 'abc', vote: 1 } }),
    ).rejects.toThrow('off')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('rejects a vote other than 1, -1 or 0, and a bad voter id', async () => {
    await expect(
      voteAiReply({ data: { aiReplyId: 'r1', voterId: 'abc', vote: 2 as 1 } }),
    ).rejects.toThrow()
    await expect(
      voteAiReply({ data: { aiReplyId: 'r1', voterId: 'A B', vote: 1 } }),
    ).rejects.toThrow()
  })
})
