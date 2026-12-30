// @vitest-environment jsdom
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Sidebar } from '../Sidebar'
import type { ReactNode } from 'react'
import { listSessions } from '@/lib/chatSessions.functions'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useParams: () => ({}),
}))
vi.mock('@/lib/chatSessions.functions', () => ({
  listSessions: vi.fn(),
  updateSessionTitle: vi.fn(),
}))

beforeEach(() => {
  i18n.loadAndActivate({ locale: 'en', messages: {} })
})
afterEach(cleanup)

const show = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <Sidebar isOpen onClose={() => {}} />
      </QueryClientProvider>
    </I18nProvider>,
  )
}

test('a list that fails to load says so and can be retried', async () => {
  vi.mocked(listSessions).mockRejectedValueOnce(new Error('ADK is down'))
  show()
  await screen.findByRole('alert')
  expect(screen.queryByText('尚無查核任務')).toBeNull()

  vi.mocked(listSessions).mockResolvedValueOnce([
    { id: 's1', title: '舊任務', lastUpdateTime: 1 },
  ] as Awaited<ReturnType<typeof listSessions>>)
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByText('舊任務')
  expect(screen.getByRole('button', { name: 'Rename' })).toBeTruthy()
})

test('an empty list says there are no sessions', async () => {
  vi.mocked(listSessions).mockResolvedValueOnce([])
  show()
  await screen.findByText('尚無查核任務')
  expect(screen.queryByRole('alert')).toBeNull()
})
