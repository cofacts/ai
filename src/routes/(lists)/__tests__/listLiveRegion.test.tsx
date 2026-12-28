// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { I18nProvider } from '@lingui/react'
import { ArticleList } from '../-components/ArticleList'
import { ReplyList } from '../-components/ReplyList'
import type * as Router from '@tanstack/react-router'
import type { I18n } from '@lingui/core'
import type { ReactNode } from 'react'

import { getI18n } from '@/lib/i18n/i18n'

// The cards link with the router's <Link>; a plain link is enough here, with no router.
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof Router>()),
  Link: ({ to, ...props }: { to: string }) => <a href={to} {...props} />,
}))

// ArticleCard measures its text to offer 閱讀全文; jsdom has no ResizeObserver.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

afterEach(cleanup)

// The page is zh-TW, as on cofacts.tw.
let i18n: I18n
beforeAll(async () => {
  i18n = await getI18n('zh-TW')
})
const inZh = (node: ReactNode) => (
  <I18nProvider i18n={i18n}>{node}</I18nProvider>
)

const NOW = '2026-12-17T12:00:00+08:00'
const message = {
  id: 'a1',
  articleType: 'TEXT',
  text: '雨水會傳播病毒',
  thumbnailUrl: null,
  replyCount: 1,
  replyRequestCount: 2,
  createdAt: '2026-12-16T12:00:00+08:00',
} as const
const listProps = {
  now: NOW,
  hasMore: false,
  loadingMore: false,
  onLoadMore: () => {},
}

const lists = {
  ArticleList: (items: number) => (
    <ArticleList
      items={items ? [message] : []}
      totalCount={items}
      {...listProps}
    />
  ),
  ReplyList: (items: number) => (
    <ReplyList
      items={items ? [{ ...message, replies: [] }] : []}
      totalCount={items}
      {...listProps}
      renderFeedback={() => null}
    />
  ),
}

describe.each(Object.entries(lists))('%s', (_, list) => {
  it('keeps one live region when a filter empties the list, and says nothing matches', () => {
    const view = render(inZh(list(1)))
    const live = view.container.querySelector('[aria-live="polite"]')
    expect(live?.textContent).toContain('1')
    expect(live?.classList.contains('sr-only')).toBe(true)

    view.rerender(inZh(list(0)))
    // The same element, so a screen reader reads its new text.
    expect(view.container.querySelector('[aria-live="polite"]')).toBe(live)
    expect(live?.textContent).toBe('沒有符合條件的訊息。')
    expect(live?.classList.contains('sr-only')).toBe(false)
    expect(screen.queryByRole('list')).toBeNull()

    view.rerender(inZh(list(1)))
    expect(view.container.querySelector('[aria-live="polite"]')).toBe(live)
    expect(live?.classList.contains('sr-only')).toBe(true)
  })
})
