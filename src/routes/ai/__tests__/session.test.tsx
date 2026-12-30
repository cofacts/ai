// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Route } from '../session.$sessionId'
import type { ComponentType } from 'react'

const { navigate, params, chat } = vi.hoisted(() => ({
  navigate: vi.fn(),
  params: { sessionId: 's1' } as { sessionId: string; toolCallId?: string },
  chat: { lastReplyDraftId: undefined as string | undefined },
}))

vi.mock('@tanstack/react-router', () => ({
  Outlet: () => null,
  createFileRoute: () => (options: unknown) => ({ options }),
  useNavigate: () => navigate,
  useParams: () => ({ ...params }),
}))
vi.mock('@/components/ChatArea', () => ({ ChatArea: () => null }))
vi.mock('@/hooks/useChat', () => ({
  useChat: () => ({ messages: [], isStreaming: true, ...chat }),
}))
vi.mock('@/lib/chatSessions.functions', () => ({ markSessionOpened: vi.fn() }))

const Page = (Route as unknown as { options: { component: ComponentType } })
  .options.component
const queryClient = new QueryClient()
/** A new element each time, so that a rerender runs the page again. */
const page = () => (
  <QueryClientProvider client={queryClient}>
    <Page />
  </QueryClientProvider>
)

beforeEach(() => {
  navigate.mockClear()
  params.toolCallId = undefined
  chat.lastReplyDraftId = undefined
})
afterEach(cleanup)

test('a draft loaded from its URL stays closed once closed', () => {
  params.toolCallId = 'draft1'
  chat.lastReplyDraftId = 'draft1'
  const { rerender } = render(page())

  params.toolCallId = undefined
  rerender(page())
  expect(navigate).not.toHaveBeenCalled()
})

test('a new draft opens by itself', () => {
  chat.lastReplyDraftId = 'draft2'
  render(page())
  expect(navigate).toHaveBeenCalledWith(
    expect.objectContaining({
      params: { sessionId: 's1', toolCallId: 'draft2' },
    }),
  )
})
