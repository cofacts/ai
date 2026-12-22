// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nProvider } from '@lingui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { Route } from '../index'
import { sendChatMessage } from '@/lib/chatCache'
import { setDraft } from '@/lib/chatDraft'
import { createSession } from '@/lib/chatSessions.functions'
import { getI18n } from '@/lib/i18n/i18n'

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBlocker: () => undefined,
  useNavigate: () => vi.fn(),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))
vi.mock('@/lib/chatSessions.functions', () => ({ createSession: vi.fn() }))
vi.mock('@/lib/chatCache', () => ({ sendChatMessage: vi.fn() }))

const ARTICLE = 'https://cofacts.tw/article/2t8bybi5rs3qw'
const box = () => screen.getByRole<HTMLTextAreaElement>('textbox')
const type = (value: string) => fireEvent.change(box(), { target: { value } })
const send = () => fireEvent.keyDown(box(), { key: 'Enter' })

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

test('a first message without a Cofacts link stays in the box, with what to do', () => {
  type('喝白蘿蔔汁可以治咳嗽')
  expect(screen.queryByRole('alert')).toBeNull()

  send()
  expect(createSession).not.toHaveBeenCalled()
  expect(box().value).toBe('喝白蘿蔔汁可以治咳嗽')
  expect(box().getAttribute('aria-describedby')).toBe(
    screen.getByRole('alert').id,
  )
  expect(
    screen.getByRole('link', { name: '回報可疑訊息' }).getAttribute('href'),
  ).toBe('/report')

  type(`喝白蘿蔔汁可以治咳嗽 ${ARTICLE}`)
  expect(screen.queryByRole('alert')).toBeNull()
})

test('a first message with a Cofacts link starts a session', async () => {
  type(ARTICLE)
  send()
  await vi.waitFor(() =>
    expect(sendChatMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      ARTICLE,
      [],
    ),
  )
  expect(box().value).toBe('')
})
