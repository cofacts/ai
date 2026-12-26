import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { createReply } from '../reply.new'
import { AUTH_EXPIRED_MESSAGE } from '@/lib/authExpired'
import { resolveAdkUserIdOrThrow } from '@/server/adkUser'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/server/adkUser', () => ({ resolveAdkUserIdOrThrow: vi.fn() }))

const mockedExec = vi.mocked(cofactsExec)

const INPUT = {
  articleId: 'a1',
  type: 'RUMOR',
  text: '  沒有這項研究。\n',
  reference: ' https://example.com ',
} as const

beforeEach(() => {
  vi.mocked(resolveAdkUserIdOrThrow).mockResolvedValue('user-1')
})

afterEach(() => {
  vi.clearAllMocks()
})

test('sends the trimmed reply and answers with its id', async () => {
  mockedExec.mockResolvedValueOnce({ CreateReply: { id: 'r1' } })
  await expect(createReply({ data: INPUT })).resolves.toEqual({ replyId: 'r1' })
  expect(mockedExec.mock.calls.at(-1)?.[1]).toEqual({
    articleId: 'a1',
    type: 'RUMOR',
    text: '沒有這項研究。',
    reference: 'https://example.com',
  })
})

test('NOT_ARTICLE needs no reference, the other types do', async () => {
  mockedExec.mockResolvedValueOnce({ CreateReply: { id: 'r1' } })
  await createReply({ data: { ...INPUT, type: 'NOT_ARTICLE', reference: '' } })
  await expect(
    createReply({ data: { ...INPUT, reference: '  ' } }),
  ).rejects.toThrow('reference is required')
  expect(mockedExec).toHaveBeenCalledTimes(1)
})

test('refuses an unknown type, empty text or a missing article', async () => {
  for (const bad of [
    { type: 'MAYBE' },
    { text: ' \n' },
    { articleId: '' },
    { reference: undefined },
  ]) {
    await expect(
      createReply({ data: { ...INPUT, ...bad } as never }),
    ).rejects.toThrow()
  }
  expect(mockedExec).not.toHaveBeenCalled()
})

test('writes nothing when the session has expired', async () => {
  vi.mocked(resolveAdkUserIdOrThrow).mockRejectedValueOnce(
    new Error(AUTH_EXPIRED_MESSAGE),
  )
  await expect(createReply({ data: INPUT })).rejects.toThrow(
    AUTH_EXPIRED_MESSAGE,
  )
  expect(mockedExec).not.toHaveBeenCalled()
})
