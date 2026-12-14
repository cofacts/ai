import { afterEach, describe, expect, test, vi } from 'vitest'

import { saveReplyRequest, voteReplyRequest } from '../-replyRequests.functions'
import { MIN_REPLY_REQUEST_REASON_LENGTH } from '../-lib'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

const mockedExec = vi.mocked(cofactsExec)

afterEach(() => {
  vi.clearAllMocks()
})

function lastVariables() {
  return mockedExec.mock.calls.at(-1)?.[1]
}

const LONG_REASON = '這則訊息的圖片是舊的，'.repeat(8)

describe('saveReplyRequest', () => {
  test('sends the trimmed reason', async () => {
    mockedExec.mockResolvedValueOnce({})
    await saveReplyRequest({
      data: { articleId: 'a1', reason: `  ${LONG_REASON}\n` },
    })
    expect(lastVariables()).toEqual({ articleId: 'a1', reason: LONG_REASON })
  })

  test('refuses a reason shorter than the minimum, counting characters', async () => {
    // Emoji are one character each, though two UTF-16 units.
    const short = '😀'.repeat(MIN_REPLY_REQUEST_REASON_LENGTH - 1)
    await expect(
      saveReplyRequest({ data: { articleId: 'a1', reason: short } }),
    ).rejects.toThrow(/at least/)
    await expect(
      saveReplyRequest({
        data: { articleId: 'a1', reason: `${' '.repeat(100)}短` },
      }),
    ).rejects.toThrow(/at least/)
    expect(mockedExec).not.toHaveBeenCalled()
  })

  test('takes exactly the minimum', async () => {
    mockedExec.mockResolvedValueOnce({})
    const exact = '字'.repeat(MIN_REPLY_REQUEST_REASON_LENGTH)
    await saveReplyRequest({ data: { articleId: 'a1', reason: exact } })
    expect(lastVariables()).toEqual({ articleId: 'a1', reason: exact })
  })

  test('refuses input that is not text', async () => {
    await expect(
      saveReplyRequest({ data: { articleId: '', reason: LONG_REASON } }),
    ).rejects.toThrow('articleId must be text')
    await expect(
      saveReplyRequest({
        data: { articleId: 'a1', reason: 42 } as never,
      }),
    ).rejects.toThrow('reason must be text')
    expect(mockedExec).not.toHaveBeenCalled()
  })
})

describe('voteReplyRequest', () => {
  test.each(['UPVOTE', 'DOWNVOTE', 'NEUTRAL'] as const)(
    'sends %s',
    async (vote) => {
      mockedExec.mockResolvedValueOnce({})
      await voteReplyRequest({ data: { replyRequestId: 'r1', vote } })
      expect(lastVariables()).toEqual({ replyRequestId: 'r1', vote })
    },
  )

  test('refuses an unknown vote or a missing id', async () => {
    await expect(
      voteReplyRequest({
        data: { replyRequestId: 'r1', vote: 'MAYBE' } as never,
      }),
    ).rejects.toThrow('vote must be')
    await expect(
      voteReplyRequest({ data: { replyRequestId: '', vote: 'UPVOTE' } }),
    ).rejects.toThrow('replyRequestId must be text')
    expect(mockedExec).not.toHaveBeenCalled()
  })
})
