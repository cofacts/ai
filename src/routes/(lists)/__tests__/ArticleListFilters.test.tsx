// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { ArticleListFilters } from '../-components/ArticleListFilters'
import { ARTICLE_LIST_STATUSES, REPLY_LIST_STATUSES } from '../-lib'
import type { SearchUpdate } from '../-components/ArticleListFilters'
import type { ArticleListSearch } from '@/lib/search-params'
import {
  ARTICLE_SORTS,
  REPLY_LIST_SORTS,
  articleListSearchSchema,
  replyListSearchSchema,
} from '@/lib/search-params'

afterEach(cleanup)

const parse = (search: Record<string, string>) =>
  articleListSearchSchema.parse(search)

/**
 * Renders the filters with `search` as the page's search, and keeps a "router": each update is
 * merged into the latest search, as the route's navigate does. The rendered props do not follow,
 * as on the real page while the new list is loading.
 */
function setup(search: ArticleListSearch) {
  let latest = search
  const onChange = vi.fn((update: SearchUpdate) => {
    latest = { ...latest, ...update(latest) }
  })
  const props = {
    statuses: ARTICLE_LIST_STATUSES,
    sorts: ARTICLE_SORTS,
    topics: [],
    loggedIn: false,
    onChange,
    onDraftChange: () => {},
    draftCount: undefined,
  }
  const view = render(<ArticleListFilters search={search} {...props} />)
  return {
    onChange,
    latest: () => latest,
    rerender: (next: ArticleListSearch) =>
      view.rerender(<ArticleListFilters search={next} {...props} />),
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

describe('the badges and sorts a page offers', () => {
  it('/replies shows neither 尚無回應 nor 我送出的', () => {
    render(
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
})
