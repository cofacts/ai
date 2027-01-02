import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { collectExistingReplies } from '../-existingReplies'
import {
  connectReply,
  getReplySuggestions,
  searchExistingReplies,
} from '../reply.existing'
import { AUTH_EXPIRED_MESSAGE } from '@/lib/authExpired'
import { resolveAdkUserIdOrThrow } from '@/server/adkUser'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/adkUser', () => ({ resolveAdkUserIdOrThrow: vi.fn() }))

const mockedExec = vi.mocked(cofactsExec)

const use = (replyId: string, articleId: string, status = 'NORMAL') => ({
  reply: { id: replyId, type: 'RUMOR' as const, text: `reply ${replyId}` },
  article: {
    id: articleId,
    text: null,
    articleType: 'TEXT' as const,
    thumbnailUrl: null,
    status,
  },
})
const ids = (replies: ReadonlyArray<{ id: string }>) =>
  replies.map(({ id }) => id)

beforeEach(() => {
  vi.mocked(resolveAdkUserIdOrThrow).mockResolvedValue('user-1')
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('collectExistingReplies', () => {
  test('lists each reply once, at its first place', () => {
    const replies = collectExistingReplies([
      { articleReplies: [use('r2', 'a1'), use('r1', 'a1')] },
      { articleReplies: [use('r1', 'a2'), use('r3', 'a2')] },
    ])
    expect(ids(replies)).toEqual(['r2', 'r1', 'r3'])
    expect(replies[1]?.article).toEqual({
      id: 'a1',
      text: '',
      articleType: 'TEXT',
      thumbnailUrl: null,
    })
  })

  test('shows a reply with a message that is not blocked, or not at all', () => {
    const replies = collectExistingReplies([
      { articleReplies: [use('r1', 'bad', 'BLOCKED'), use('r1', 'a2')] },
      { articleReplies: [use('r2', 'bad', 'BLOCKED')] },
    ])
    expect(replies.map(({ id, article }) => [id, article.id])).toEqual([
      ['r1', 'a2'],
    ])
  })
})

test('suggests replies to messages sent together before those to similar ones', async () => {
  mockedExec.mockResolvedValueOnce({
    GetArticle: {
      cooccurrences: [
        {
          articles: [
            { articleReplies: [use('together', 'a1')] },
            { articleReplies: [use('both', 'a2')] },
          ],
        },
      ],
      relatedArticles: {
        edges: [
          { node: { articleReplies: [use('both', 'a3')] } },
          { node: { articleReplies: [use('similar', 'a3')] } },
        ],
      },
    },
  })
  expect(ids(await getReplySuggestions({ data: 'a0' }))).toEqual([
    'together',
    'both',
    'similar',
  ])
})

describe('searchExistingReplies', () => {
  test('searches the messages or the replies, and keeps the order of the results', async () => {
    const edges = [
      { node: { articleReplies: [use('r2', 'a2')] } },
      { node: { articleReplies: [use('r1', 'a1')] } },
    ]
    mockedExec.mockResolvedValueOnce({ ListArticles: { edges } })
    mockedExec.mockResolvedValueOnce({ ListReplies: { edges } })
    for (const source of ['messages', 'replies'] as const) {
      expect(
        ids(await searchExistingReplies({ data: { q: ' 疫苗 ', source } })),
      ).toEqual(['r2', 'r1'])
    }
    expect(mockedExec.mock.calls.map(([, variables]) => variables)).toEqual([
      { q: '疫苗', first: 25 },
      { q: '疫苗', first: 25 },
    ])
  })

  test('refuses an empty keyword or an unknown source', async () => {
    for (const bad of [
      { q: ' ', source: 'messages' },
      { q: '疫苗', source: 'mine' },
    ]) {
      await expect(
        searchExistingReplies({ data: bad as never }),
      ).rejects.toThrow()
    }
    expect(mockedExec).not.toHaveBeenCalled()
  })
})

describe('connectReply', () => {
  test('adds the reply to the message', async () => {
    mockedExec.mockResolvedValueOnce({ CreateArticleReply: [] })
    await connectReply({ data: { articleId: 'a1', replyId: 'r1' } })
    expect(mockedExec.mock.calls.at(-1)?.[1]).toEqual({
      articleId: 'a1',
      replyId: 'r1',
    })
  })

  test('writes nothing without ids or when the session has expired', async () => {
    await expect(
      connectReply({ data: { articleId: 'a1' } as never }),
    ).rejects.toThrow('replyId')
    vi.mocked(resolveAdkUserIdOrThrow).mockRejectedValueOnce(
      new Error(AUTH_EXPIRED_MESSAGE),
    )
    await expect(
      connectReply({ data: { articleId: 'a1', replyId: 'r1' } }),
    ).rejects.toThrow(AUTH_EXPIRED_MESSAGE)
    expect(mockedExec).not.toHaveBeenCalled()
  })
})
