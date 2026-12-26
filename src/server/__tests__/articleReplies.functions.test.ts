import { afterEach, describe, expect, test, vi } from 'vitest'

import {
  listArticleReplyFeedbacks,
  updateArticleReplyStatus,
  voteArticleReply,
} from '../articleReplies.functions'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

const mockedExec = vi.mocked(cofactsExec)
const ids = { articleId: 'a1', replyId: 'r1' }

afterEach(() => {
  vi.clearAllMocks()
})

function lastVariables() {
  return mockedExec.mock.calls.at(-1)?.[1]
}

describe('voteArticleReply', () => {
  test('sends a vote with its trimmed reason', async () => {
    mockedExec.mockResolvedValueOnce({})
    await voteArticleReply({
      data: { ...ids, vote: 'DOWNVOTE', comment: '  沒有出處  ' },
    })
    expect(lastVariables()).toEqual({
      ...ids,
      vote: 'DOWNVOTE',
      comment: '沒有出處',
    })
  })

  test('drops an empty reason, and any reason when taking a vote back', async () => {
    mockedExec.mockResolvedValue({})
    await voteArticleReply({ data: { ...ids, vote: 'UPVOTE', comment: '  ' } })
    expect(lastVariables()).toMatchObject({ comment: undefined })
    await voteArticleReply({
      data: { ...ids, vote: 'NEUTRAL', comment: 'x' },
    })
    expect(lastVariables()).toMatchObject({
      vote: 'NEUTRAL',
      comment: undefined,
    })
  })

  test('cuts a long reason by character', async () => {
    mockedExec.mockResolvedValueOnce({})
    await voteArticleReply({
      data: { ...ids, vote: 'UPVOTE', comment: '😀'.repeat(1200) },
    })
    const { comment } = lastVariables() as { comment: string }
    expect(Array.from(comment)).toHaveLength(1000)
  })

  test('refuses an unknown vote or missing ids', async () => {
    await expect(
      voteArticleReply({ data: { ...ids, vote: 'MAYBE' } as never }),
    ).rejects.toThrow('vote must be')
    await expect(
      voteArticleReply({ data: { ...ids, replyId: '', vote: 'UPVOTE' } }),
    ).rejects.toThrow('replyId must be text')
    expect(mockedExec).not.toHaveBeenCalled()
  })
})

describe('listArticleReplyFeedbacks', () => {
  test('returns the up and down votes', async () => {
    mockedExec.mockResolvedValueOnce({
      ListArticleReplyFeedbacks: {
        edges: [
          { node: { id: 'f1', vote: 'UPVOTE', comment: '好' } },
          { node: { id: 'f2', vote: 'NEUTRAL', comment: null } },
          { node: { id: 'f3', vote: 'DOWNVOTE', comment: null } },
        ],
      },
    })
    const feedbacks = await listArticleReplyFeedbacks({ data: ids })
    expect(lastVariables()).toEqual(ids)
    expect(feedbacks.map((f) => f.id)).toEqual(['f1', 'f3'])
  })

  test('is empty when rumors-api has none', async () => {
    mockedExec.mockResolvedValueOnce({ ListArticleReplyFeedbacks: null })
    expect(await listArticleReplyFeedbacks({ data: ids })).toEqual([])
  })
})

describe('updateArticleReplyStatus', () => {
  test.each(['DELETED', 'NORMAL'] as const)('sends %s', async (status) => {
    mockedExec.mockResolvedValueOnce({})
    await updateArticleReplyStatus({ data: { ...ids, status } })
    expect(lastVariables()).toEqual({ ...ids, status })
  })

  test('refuses any other status', async () => {
    await expect(
      updateArticleReplyStatus({
        data: { ...ids, status: 'BLOCKED' } as never,
      }),
    ).rejects.toThrow('status must be NORMAL or DELETED')
    expect(mockedExec).not.toHaveBeenCalled()
  })
})
