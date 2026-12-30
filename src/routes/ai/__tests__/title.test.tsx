// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Route } from '../index'
import type { ComponentType } from 'react'
import { createSession } from '@/lib/chatSessions.functions'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  useBlocker: () => undefined,
  useNavigate: () => vi.fn(),
}))
vi.mock('@/lib/chatSessions.functions', () => ({ createSession: vi.fn() }))
vi.mock('@/lib/chatCache', () => ({ sendChatMessage: vi.fn() }))

afterEach(cleanup)

test('a long title is not cut in the middle of an emoji', async () => {
  const Page = (Route as unknown as { options: { component: ComponentType } })
    .options.component
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  )
  const start = '傳'.repeat(39) + '😀'
  const box = screen.getByRole('textbox')
  fireEvent.change(box, { target: { value: `${start}後面還有` } })
  fireEvent.keyDown(box, { key: 'Enter' })

  await vi.waitFor(() =>
    expect(createSession).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: `${start}...` }),
    }),
  )
})
