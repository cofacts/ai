// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { I18nProvider } from '@lingui/react'
import { ArticleListFilters } from '../-components/ArticleListFilters'
import {
  ARTICLE_LIST_STATUSES,
  REPLY_LIST_STATUSES,
  USER_REPLY_SORT_LABELS,
} from '../-lib'
import type { I18n } from '@lingui/core'
import type { ReactNode } from 'react'

import type { SearchUpdate } from '../-components/ArticleListFilters'
import type { ArticleListSearch } from '@/lib/search-params'
import {
  ARTICLE_SORTS,
  REPLY_LIST_SORTS,
  USER_REPLY_SORTS,
  articleListSearchSchema,
  replyListSearchSchema,
} from '@/lib/search-params'
import { getI18n } from '@/lib/i18n/i18n'

afterEach(cleanup)

// The page is zh-TW, as on cofacts.tw.
let i18n: I18n
beforeAll(async () => {
  i18n = await getI18n('zh-TW')
})
const inZh = (node: ReactNode) => (
  <I18nProvider i18n={i18n}>{node}</I18nProvider>
)

const parse = (search: Record<string, string>) =>
  articleListSearchSchema.parse(search)

/**
 * Renders the filters with `search` as the page's search, and keeps a "router": each update is
 * merged into the latest search, as the route's navigate does. The rendered props do not follow,
 * as on the real page while the new list is loading.
 */
function setup(search: ArticleListSearch, loggedIn = false) {
  let latest = search
  const onChange = vi.fn((update: SearchUpdate) => {
    latest = { ...latest, ...(update(latest) as Partial<ArticleListSearch>) }
  })
  const props = {
    statuses: ARTICLE_LIST_STATUSES,
    sorts: ARTICLE_SORTS,
    topics: [],
    loggedIn,
    onChange,
    onDraftChange: () => {},
    draftCount: undefined,
  }
  const view = render(inZh(<ArticleListFilters search={search} {...props} />))
  return {
    onChange,
    latest: () => latest,
    rerender: (next: ArticleListSearch) =>
      view.rerender(inZh(<ArticleListFilters search={next} {...props} />)),
  }
}

// The desktop and mobile layouts both render (CSS picks one); use the first.
const field = (name: '從' | '到') => screen.getAllByLabelText(name)[0]!
const timeValue = () =>
  screen.getAllByRole('combobox', { name: '時間' })[0]!.textContent

describe('自訂範圍', () => {
  it('keeps the first day when the second is picked before the list loads', () => {
    const { latest } = setup(parse({ from: '2026-11-01' }))
    fireEvent.change(field('從'), { target: { value: '2026-12-01' } })
    fireEvent.change(field('到'), { target: { value: '2026-12-05' } })
    expect(latest()).toMatchObject({ from: '2026-12-01', to: '2026-12-05' })
  })

  it('sends a day held back while the range ran backward once the range runs forward', () => {
    const { latest, rerender } = setup(
      parse({ from: '2026-11-01', to: '2026-11-05' }),
    )
    // 從 after 到: held back.
    fireEvent.change(field('從'), { target: { value: '2026-12-01' } })
    expect(latest()).toMatchObject({ from: '2026-11-01', to: '2026-11-05' })
    // 到 now makes the range forward: both go.
    fireEvent.change(field('到'), { target: { value: '2026-12-10' } })
    expect(latest()).toMatchObject({ from: '2026-12-01', to: '2026-12-10' })
    rerender(latest())
    expect(field('從')).toHaveProperty('value', '2026-12-01')
    expect(field('到')).toHaveProperty('value', '2026-12-10')
  })

  it('does not send a day while its year is still being typed', () => {
    const { onChange } = setup(parse({ from: '2026-12-01' }))
    for (const value of ['0002-12-05', '0020-12-05', '0202-12-05'])
      fireEvent.change(field('到'), { target: { value } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.change(field('到'), { target: { value: '2026-12-05' } })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('follows the URL when it changes elsewhere, such as Back', () => {
    const { rerender } = setup(parse({ period: '7d' }))
    expect(timeValue()).toBe('一週內')
    expect(screen.queryAllByLabelText('從')).toHaveLength(0)

    rerender(parse({ from: '2026-11-01' }))
    expect(timeValue()).toBe('自訂範圍')
    expect(field('從')).toHaveProperty('value', '2026-11-01')

    rerender(parse({}))
    expect(timeValue()).toBe('時間不限')
    expect(screen.queryAllByLabelText('從')).toHaveLength(0)
  })
})

describe('我查核過的, 我沒查過的 and 我送出的', () => {
  const search = parse({ status: 'not-replied-by-me,asked-once' })
  const badge = (name: string) =>
    screen.getAllByRole('button', { name })[0] as HTMLButtonElement

  it('show as not chosen and disabled without a login, though the URL has them', () => {
    setup(search)
    expect(badge('我沒查過的').disabled).toBe(true)
    expect(badge('我沒查過的').getAttribute('aria-pressed')).toBe('false')
    // Others are unaffected.
    expect(badge('僅一人回報').getAttribute('aria-pressed')).toBe('true')
  })

  it('stay chosen with a login', () => {
    setup(search, true)
    expect(badge('我沒查過的').disabled).toBe(false)
    expect(badge('我沒查過的').getAttribute('aria-pressed')).toBe('true')
  })

  it('are left out of the count on 篩選 without a login', () => {
    setup(search)
    expect(screen.getByRole('button', { name: '篩選（1）' })).toBeTruthy()
    cleanup()
    setup(search, true)
    expect(screen.getByRole('button', { name: '篩選（2）' })).toBeTruthy()
  })
})

describe('the badges and sorts a page offers', () => {
  it('/replies shows neither 無人查核 nor 我送出的', () => {
    render(
      inZh(
        <ArticleListFilters
          search={replyListSearchSchema.parse({})}
          statuses={REPLY_LIST_STATUSES}
          sorts={REPLY_LIST_SORTS}
          topics={[]}
          loggedIn
          onChange={() => {}}
          onDraftChange={() => {}}
          draftCount={undefined}
        />,
      ),
    )
    const group = screen.getAllByRole('group', { name: '篩選條件' })[0]!
    const names = Array.from(group.querySelectorAll('button')).map(
      (b) => b.textContent,
    )
    expect(names).toEqual([
      '僅一人回報',
      '熱門回報',
      '多份查核',
      '尚無有效查核',
      '查核有效',
      '我查核過的',
      '我沒查過的',
    ])
    expect(
      screen.getAllByRole('combobox', { name: '排序' })[0]!.textContent,
    ).toBe('最近被查核')
  })

  it('a page with a fixed order and only 主題 shows 時間 and 主題 and nothing else', () => {
    render(
      inZh(
        <ArticleListFilters
          search={parse({})}
          statuses={[]}
          sorts={[]}
          groups={['topic']}
          topics={[{ id: 't1', title: '健康' }]}
          loggedIn={false}
          onChange={() => {}}
          onDraftChange={() => {}}
          draftCount={undefined}
        />,
      ),
    )
    expect(screen.getAllByRole('combobox', { name: '時間' })).toHaveLength(2)
    expect(screen.queryAllByRole('combobox', { name: '排序' })).toHaveLength(0)
    for (const name of ['格式', '篩選條件', '被認為'])
      expect(screen.queryAllByRole('group', { name })).toHaveLength(0)
    expect(screen.getByRole('button', { name: '主題' })).toBeTruthy()
  })

  it('a user page names its own 排序 choices, and takes the one chosen', () => {
    const onChange = vi.fn()
    render(
      inZh(
        <ArticleListFilters
          search={{ ...parse({}), sort: 'my-reply' }}
          statuses={[]}
          sorts={USER_REPLY_SORTS}
          sortLabels={USER_REPLY_SORT_LABELS}
          groups={['media', 'replyType', 'topic']}
          topics={[]}
          loggedIn={false}
          onChange={onChange}
          onDraftChange={() => {}}
          draftCount={undefined}
        />,
      ),
    )
    // Its own reply and anyone's latest read apart.
    expect(
      screen.getAllByRole('combobox', { name: '排序' })[0]!.textContent,
    ).toBe('最近被查核')
    expect(screen.queryAllByRole('group', { name: '篩選條件' })).toHaveLength(0)
  })

  it('a page with only 時間 has no badge rows and no 篩選 button', () => {
    render(
      inZh(
        <ArticleListFilters
          search={parse({})}
          statuses={[]}
          sorts={[]}
          groups={[]}
          topics={[]}
          loggedIn={false}
          onChange={() => {}}
          onDraftChange={() => {}}
          draftCount={undefined}
        />,
      ),
    )
    expect(screen.getAllByRole('combobox', { name: '時間' })).toHaveLength(2)
    expect(screen.queryByRole('separator')).toBeNull()
    expect(screen.queryByRole('button', { name: '篩選' })).toBeNull()
  })
})
