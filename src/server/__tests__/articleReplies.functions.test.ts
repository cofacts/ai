import { afterEach, describe, expect, test, vi } from 'vitest'

import { updateArticleReplyStatus } from '../articleReplies.functions'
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
