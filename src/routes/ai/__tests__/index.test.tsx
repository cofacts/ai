// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nProvider } from '@lingui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { Route } from '../index'
import { toast } from '@/components/ui/toast'
import { sendChatMessage } from '@/lib/chatCache'
import { setDraft } from '@/lib/chatDraft'
import { createSession } from '@/lib/chatSessions.functions'
import { getI18n } from '@/lib/i18n/i18n'

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBlocker: () => undefined,
  useNavigate: () => vi.fn(),
}))
vi.mock('@/components/ui/toast', () => ({ toast: { add: vi.fn() } }))
vi.mock('@/lib/chatSessions.functions', () => ({ createSession: vi.fn() }))
vi.mock('@/lib/chatCache', () => ({ sendChatMessage: vi.fn() }))

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox')
const send = (value: string) => {
  fireEvent.change(box(), { target: { value } })
  fireEvent.keyDown(box(), { key: 'Enter' })
}

beforeEach(async () => {
  const LandingPage = Route.options.component!
  render(
    <I18nProvider i18n={await getI18n('zh-TW')}>
      <QueryClientProvider client={new QueryClient()}>
        <LandingPage />
      </QueryClientProvider>
    </I18nProvider>,
  )
})
afterEach(() => {
  cleanup()
  setDraft('', '')
  vi.clearAllMocks()
})

test.each(['喝白蘿蔔汁可以治咳嗽', 'https://today.line.me/TW/article/v9qjD0'])(
  'without a Cofacts link, shows a toast and keeps the message: %s',
  async (text) => {
    send(text)
    expect(toast.add).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(box().value).toBe(text))
    expect(createSession).not.toHaveBeenCalled()
  },
)

test.each([
  'https://cofacts.tw/article/2t8bybi5rs3qw',
  '幫我查 https://dev.cofacts.ai/article/2t8bybi5rs3qw',
])('with a Cofacts link, starts a session: %s', async (text) => {
  send(text)
  await vi.waitFor(() =>
    expect(sendChatMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      text,
      [],
    ),
  )
  expect(toast.add).not.toHaveBeenCalled()
})
