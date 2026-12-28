import { describe, expect, it } from 'vitest'

import { ARTICLE_REPLIES_CAP, countCitations } from '../citations'

const links = (...statuses: Array<string>) =>
  statuses.map((status) => ({ status }))

describe('countCitations', () => {
  it('counts only the messages that still use the reply', () => {
    expect(
      countCitations(links('NORMAL', 'DELETED', 'NORMAL', 'BLOCKED')),
    ).toEqual({ citationCount: 2, citationCountCapped: false })
  })

  it('calls the count capped when rumors-api returned its maximum of links', () => {
    const full = links(...Array<string>(ARTICLE_REPLIES_CAP).fill('NORMAL'))
    expect(countCitations(full)).toEqual({
      citationCount: 10,
      citationCountCapped: true,
    })
  })

  it('is still capped when some of the returned links are deleted: more NORMAL ones may follow', () => {
    const full = links(
      ...Array<string>(ARTICLE_REPLIES_CAP - 2).fill('NORMAL'),
      'DELETED',
      'BLOCKED',
    )
    expect(countCitations(full)).toEqual({
      citationCount: 8,
      citationCountCapped: true,
    })
  })

  it('is not capped one link short of the maximum', () => {
    const almost = links(
      ...Array<string>(ARTICLE_REPLIES_CAP - 1).fill('NORMAL'),
    )
    expect(countCitations(almost)).toEqual({
      citationCount: 9,
      citationCountCapped: false,
    })
  })
})
