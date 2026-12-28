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

test('a session that cannot be created gives the text and files back', async () => {
  vi.mocked(createSession).mockRejectedValue(new Error('建立失敗'))
  const Page = (Route as unknown as { options: { component: ComponentType } })
    .options.component
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  )
  const box = screen.getByRole<HTMLTextAreaElement>('textbox')
  fireEvent.change(box, { target: { value: '可疑訊息' } })
  fireEvent.change(container.querySelector('input[type=file]')!, {
    target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
  })
  fireEvent.keyDown(box, { key: 'Enter' })

  await screen.findByText('建立失敗')
  await vi.waitFor(() => expect(box.value).toBe('可疑訊息'))
  expect(screen.getByTitle('a.png')).toBeTruthy()
})
