import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/adkUser', () => ({
  resolveAdkUserIdOrThrow: vi.fn(() => Promise.resolve('u1')),
}))
const writeState = vi.fn()
vi.mock('@/server/runs/index.server', () => ({
  runBus: vi.fn(() => Promise.resolve({ writeState })),
}))

const { updateSessionTitle } = await import('../chatSessions.functions')

describe('updateSessionTitle', () => {
  beforeEach(() => writeState.mockReset())

  test('writes the title when no run holds the session', async () => {
    writeState.mockResolvedValue(false)
    await expect(
      updateSessionTitle({ data: { sessionId: 's1', title: 'New' } }),
    ).resolves.toEqual({ ok: true })
    expect(writeState).toHaveBeenCalledWith('u1', 's1', expect.any(Object))
  })

  test('answers busy, without throwing, while a run holds the session', async () => {
    writeState.mockResolvedValue(true)
    await expect(
      updateSessionTitle({ data: { sessionId: 's1', title: 'New' } }),
    ).resolves.toEqual({ ok: false, reason: 'busy' })
  })
})
