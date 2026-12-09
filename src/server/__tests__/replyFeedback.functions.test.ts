import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const { voteOnReply, listReplyFeedbacks, replyFeedbacksQuery } =
  await import('../replyFeedback.functions')
const { QueryClient } = await import('@tanstack/react-query')

const exec = vi.mocked(cofactsExec)

beforeEach(() => exec.mockReset())

describe('voteOnReply', () => {
  it('sends the vote with its reason, and returns the counts and vote rumors-api saved', async () => {
    exec.mockResolvedValue({
      CreateOrUpdateArticleReplyFeedback: {
        positiveFeedbackCount: 5,
        negativeFeedbackCount: 2,
        ownVote: 'UPVOTE',
      },
    })
    await expect(
      voteOnReply({
        data: { articleId: 'a', replyId: 'r', vote: 'UPVOTE', comment: '清楚' },
      }),
    ).resolves.toEqual({
      positiveCount: 5,
      negativeCount: 2,
      ownVote: 'UPVOTE',
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      articleId: 'a',
      replyId: 'r',
      vote: 'UPVOTE',
      comment: '清楚',
    })
  })

  it('takes a vote back without a reason, and reads NEUTRAL as no vote', async () => {
    exec.mockResolvedValue({
      CreateOrUpdateArticleReplyFeedback: {
        positiveFeedbackCount: 4,
        negativeFeedbackCount: 2,
        ownVote: 'NEUTRAL',
      },
    })
    const saved = await voteOnReply({
      data: { articleId: 'a', replyId: 'r', vote: 'NEUTRAL', comment: 'x' },
    })
    expect(saved.ownVote).toBeNull()
    expect(exec).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ vote: 'NEUTRAL', comment: '' }),
    )
  })

  it.each([
    [{ replyId: 'r', vote: 'UPVOTE' }],
    [{ articleId: 'a', vote: 'UPVOTE' }],
    [{ articleId: 'a', replyId: 'r', vote: 'LIKE' }],
  ])('refuses bad input without calling rumors-api: %o', async (data) => {
    await expect(voteOnReply({ data })).rejects.toThrow()
    expect(exec).not.toHaveBeenCalled()
  })

  it('fails when rumors-api saves nothing', async () => {
    exec.mockResolvedValue({ CreateOrUpdateArticleReplyFeedback: null })
    await expect(
      voteOnReply({ data: { articleId: 'a', replyId: 'r', vote: 'UPVOTE' } }),
    ).rejects.toThrow()
  })
})

describe('listReplyFeedbacks', () => {
  it('lists the votes with their reasons and voters, leaving out taken-back ones', async () => {
    exec.mockResolvedValue({
      ListArticleReplyFeedbacks: {
        edges: [
          {
            node: {
              id: 'f1',
              vote: 'DOWNVOTE',
              comment: '來源不足',
              createdAt: '2026-12-01T00:00:00Z',
              userId: 'u-v',
              user: {
                name: 'v',
                avatarUrl: null,
                avatarType: null,
                avatarData: null,
              },
            },
          },
          {
            node: {
              id: 'f2',
              vote: 'NEUTRAL',
              comment: null,
              createdAt: null,
              userId: 'u-w',
              user: null,
            },
          },
        ],
      },
    })
    await expect(
      listReplyFeedbacks({ data: { articleId: 'a', replyId: 'r' } }),
    ).resolves.toEqual([
      {
        id: 'f1',
        vote: 'DOWNVOTE',
        comment: '來源不足',
        createdAt: '2026-12-01T00:00:00Z',
        userId: 'u-v',
        user: {
          name: 'v',
          avatarUrl: null,
          avatarType: null,
          avatarData: null,
        },
      },
    ])
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      articleId: 'a',
      replyId: 'r',
    })
  })
})

describe('replyFeedbacksQuery', () => {
  const key = { articleId: 'a', replyId: 'r' }
  const empty = { ListArticleReplyFeedbacks: { edges: [] } }
  // As the app's router sets it: without its own staleTime, a query never goes stale.
  const newClient = () =>
    new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    })

  it('counts the reasons as fresh for a few minutes, then loads them again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      exec.mockResolvedValue(empty)
      const queryClient = newClient()
      await queryClient.fetchQuery(replyFeedbacksQuery(key))
      await queryClient.fetchQuery(replyFeedbacksQuery(key))
      expect(exec).toHaveBeenCalledTimes(1)

      vi.setSystemTime(Date.now() + 10 * 60_000)
      await queryClient.fetchQuery(replyFeedbacksQuery(key))
      expect(exec).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
