// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { I18nProvider } from '@lingui/react'
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { ReplyVotes } from '../ReplyVotes'
import type { I18n } from '@lingui/core'
import type { ComponentProps } from 'react'

import { getI18n } from '@/lib/i18n/i18n'
import { voteOnReply } from '@/server/replyFeedback.functions'

const auth = vi.hoisted(() => ({
  user: null as { id: string } | null,
  login: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ useAuth: () => auth }))
vi.mock('@/server/replyFeedback.functions', () => ({
  voteOnReply: vi.fn(),
  replyFeedbacksQuery: (key: object) => ({
    queryKey: ['ListReplyFeedbacks', key],
    queryFn: () => [],
  }),
}))

let i18n: I18n
beforeAll(async () => {
  i18n = await getI18n('zh-TW')
})
beforeEach(() => {
  auth.user = { id: 'me' }
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const reply = {
  id: 'r1',
  authorId: 'someone',
  positiveCount: 5,
  negativeCount: 2,
  ownVote: 'UPVOTE' as const,
}

/** The same reply twice, as on two pages, so a vote on one must show on the other. */
function show(
  props: Partial<ComponentProps<typeof ReplyVotes>> = {},
  onError = vi.fn(),
) {
  const client = new QueryClient({
    mutationCache: new MutationCache({ onError }),
  })
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <ReplyVotes articleId="a1" reply={reply} {...props} />
        <ReplyVotes articleId="a1" reply={reply} {...props} />
      </QueryClientProvider>
    </I18nProvider>,
  )
}
const helpful = () =>
  screen.getAllByRole<HTMLButtonElement>('button', { name: /^有幫助/ })

test('a saved vote shows wherever the reply does, without loading the page again', async () => {
  vi.mocked(voteOnReply).mockResolvedValue({
    positiveCount: 4,
    negativeCount: 2,
    ownVote: null,
  })
  show()
  // Pressing the vote one gave takes it back at once.
  fireEvent.click(helpful()[0]!)
  await waitFor(() =>
    expect(helpful().map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
    ]),
  )
  expect(helpful().every((b) => b.textContent.includes('4'))).toBe(true)
  expect(voteOnReply).toHaveBeenCalledExactlyOnceWith({
    data: { articleId: 'a1', replyId: 'r1', vote: 'NEUTRAL' },
  })
})

test('a failed vote reaches the global onError, which opens the login when the session expired', async () => {
  const error = new Error('AUTH_EXPIRED')
  vi.mocked(voteOnReply).mockRejectedValue(error)
  const onError = vi.fn()
  show({}, onError)
  fireEvent.click(helpful()[0]!)
  await waitFor(() => expect(onError).toHaveBeenCalled())
  expect(onError.mock.calls[0]?.[0]).toBe(error)
  expect(helpful()[0]!.getAttribute('aria-pressed')).toBe('true')
})

test('one cannot vote on a reply one added, or on a deleted one', () => {
  show({ reply: { ...reply, authorId: 'me' } })
  expect(helpful()[0]!.disabled).toBe(true)
  cleanup()
  show({ disabled: true })
  expect(helpful()[0]!.disabled).toBe(true)
  cleanup()
  show()
  expect(helpful()[0]!.disabled).toBe(false)
})

test('logged out: no own vote from data loaded before, and a vote asks for the login', () => {
  auth.user = null
  show()
  expect(helpful()[0]!.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(helpful()[0]!)
  expect(auth.login).toHaveBeenCalled()
  expect(voteOnReply).not.toHaveBeenCalled()
})
