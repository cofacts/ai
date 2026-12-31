// @vitest-environment jsdom
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { FeedbackButtons } from '../FeedbackButtons'
import {
  getFeedbackForTrace,
  submitFeedbackForTrace,
} from '@/server/feedbackScores.functions'

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('@/server/feedbackScores.functions', () => ({
  getFeedbackForTrace: vi.fn(),
  submitFeedbackForTrace: vi.fn(),
}))

beforeEach(() => {
  i18n.loadAndActivate({ locale: 'en', messages: {} })
  vi.mocked(getFeedbackForTrace).mockResolvedValue({
    value: null,
    comment: null,
  })
  vi.mocked(submitFeedbackForTrace).mockResolvedValue({ ok: true })
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

// As in src/router.tsx.
const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } },
  })

const show = (client = newClient()) =>
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <FeedbackButtons traceId="t1" />
      </QueryClientProvider>
    </I18nProvider>,
  )

// `hidden`: an open popover hides the rest of the page from the queries.
const isPressed = (name: string) =>
  screen
    .getByRole('button', { name, hidden: true })
    .getAttribute('aria-pressed') === 'true'
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name, hidden: true }))

test('a vote is still there after leaving the session and coming back', async () => {
  const client = newClient()
  const { unmount } = show(client)
  await vi.waitFor(() => expect(client.isFetching()).toBe(0))
  press('讚')
  await vi.waitFor(() => expect(isPressed('讚')).toBe(true))
  await vi.waitFor(() => expect(client.isMutating()).toBe(0))

  unmount()
  show(client)
  expect(isPressed('讚')).toBe(true)

  press('讚')
  await vi.waitFor(() => expect(isPressed('讚')).toBe(false))
  expect(submitFeedbackForTrace).toHaveBeenLastCalledWith({
    data: { traceId: 't1', value: 0, comment: '' },
  })
})

test('a vote that fails to send goes back to the saved one and says so', async () => {
  vi.mocked(getFeedbackForTrace).mockResolvedValue({ value: -1, comment: null })
  vi.mocked(submitFeedbackForTrace).mockRejectedValue(new Error('502'))
  show()
  await vi.waitFor(() => expect(isPressed('倒讚')).toBe(true))
  press('讚')
  await screen.findByText('Failed to send. Please try again later.')
  expect(isPressed('讚')).toBe(false)
  expect(isPressed('倒讚')).toBe(true)
  // The form still asks about the vote that was pressed.
  screen.getByText('哪些地方做得好？')
})

test('two votes that both fail go back to the saved one', async () => {
  vi.mocked(submitFeedbackForTrace).mockRejectedValue(new Error('502'))
  const client = newClient()
  show(client)
  await vi.waitFor(() => expect(client.isFetching()).toBe(0))
  press('讚')
  press('倒讚')
  await vi.waitFor(() =>
    expect(submitFeedbackForTrace).toHaveBeenCalledTimes(2),
  )
  await screen.findByRole('alert', { hidden: true })
  expect(isPressed('讚')).toBe(false)
  expect(isPressed('倒讚')).toBe(false)
})

test('a slow answer about the saved vote does not undo a new one', async () => {
  let answer = (_: { value: null; comment: null }) => {}
  vi.mocked(getFeedbackForTrace).mockReturnValue(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  const client = newClient()
  show(client)
  press('讚')
  await vi.waitFor(() => expect(client.isMutating()).toBe(0))
  answer({ value: null, comment: null })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(isPressed('讚')).toBe(true)
})
