import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'

import { articleReplyVoteQuery } from '../articleReplyVote'
import { articleQuery } from '@/routes/article.$id/index'
import { replyQuery } from '@/routes/reply.$id/index'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/lib/pageOrigin', () => ({
  getPageOrigin: () => 'https://example.test',
}))

const mockedExec = vi.mocked(cofactsExec)

const articleReply = (articleId: string, replyId: string, status: string) => ({
  articleId,
  replyId,
  replyType: 'RUMOR',
  status,
  createdAt: '2026-01-01T00:00:00Z',
  canUpdateStatus: false,
  positiveFeedbackCount: 3,
  negativeFeedbackCount: 1,
  ownVote: 'UPVOTE',
  user: null,
  article: { id: articleId, text: articleId },
})
const votes = { positiveCount: 3, negativeCount: 1, ownVote: 'UPVOTE' }

const votesOf = (client: QueryClient, articleId: string, replyId: string) =>
  client.getQueryData(articleReplyVoteQuery({ articleId, replyId }).queryKey)

// Queries seed the votes only in the browser. The last test takes the window away.
beforeEach(() => vi.stubGlobal('window', {}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const article = {
  GetArticle: {
    id: 'a1',
    articleReplies: [
      articleReply('a1', 'r1', 'NORMAL'),
      articleReply('a1', 'r2', 'DELETED'),
    ],
  },
}

describe('the votes shared by every page that shows a reply', () => {
  test('/article/:id seeds those of all its replies', async () => {
    mockedExec.mockResolvedValue(article)
    const client = new QueryClient()
    await client.fetchQuery(articleQuery('a1'))
    expect(votesOf(client, 'a1', 'r1')).toEqual(votes)
    expect(votesOf(client, 'a1', 'r2')).toEqual(votes)
  })

  test('/reply/:id seeds those of the reply on each message', async () => {
    mockedExec.mockResolvedValue({
      GetUser: null,
      GetReply: {
        id: 'r1',
        text: 'x',
        articleReplies: [
          articleReply('a1', 'r1', 'NORMAL'),
          articleReply('a2', 'r1', 'NORMAL'),
        ],
        similarReplies: { edges: [] },
      },
    })
    const client = new QueryClient()
    await client.fetchQuery(replyQuery('r1'))
    expect(votesOf(client, 'a1', 'r1')).toEqual(votes)
    expect(votesOf(client, 'a2', 'r1')).toEqual(votes)
  })

  test('are not seeded on the server, so the HTML carries them once', async () => {
    vi.stubGlobal('window', undefined)
    mockedExec.mockResolvedValue(article)
    const client = new QueryClient()
    await client.fetchQuery(articleQuery('a1'))
    expect(votesOf(client, 'a1', 'r1')).toBeUndefined()
  })
})
