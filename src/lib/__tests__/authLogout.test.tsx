// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { AuthProvider, useAuth } from '../auth'
import type { ReactNode } from 'react'
import type { CofactsUser } from '../auth'

const callLogout = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => callLogout }))
vi.mock('@tanstack/react-router', () => ({ useRouter: () => ({}) }))
vi.mock('@/server/auth.functions', () => ({ logout: vi.fn() }))
vi.mock('@/server/me.functions', () => ({ getCurrentUserServerFn: vi.fn() }))
vi.mock('@/components/LoginModal', () => ({ LoginModal: () => null }))

const alice = { id: 'user-1', name: 'Alice' } as CofactsUser

function renderAuth() {
  const queryClient = new QueryClient()
  return renderHook(() => useAuth(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <AuthProvider serverLoadedUser={alice}>{children}</AuthProvider>
      </QueryClientProvider>
    ),
  })
}

beforeEach(() => {
  callLogout.mockReset()
})
afterEach(cleanup)

test('logging out clears the user', async () => {
  callLogout.mockResolvedValue(undefined)
  const { result } = renderAuth()
  await act(() => result.current.logout())
  await vi.waitFor(() => expect(result.current.user).toBeNull())
})

test('a logout the server never did rejects and leaves the user logged in', async () => {
  callLogout.mockRejectedValue(new Error('offline'))
  const { result } = renderAuth()
  await act(async () => {
    await expect(result.current.logout()).rejects.toThrow('offline')
  })
  expect(result.current.user).toEqual(alice)
})
