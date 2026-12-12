import { describe, expect, it } from 'vitest'
import { getSpamReportUrl } from '../spamReport'

describe('getSpamReportUrl', () => {
  it('prefills the author, the item and the page, as rumors-site does', () => {
    const href = getSpamReportUrl({
      userId: 'u1',
      itemType: 'articleReplyFeedback',
      itemId: 'a1,r1',
      url: 'https://cofacts.tw/replies?status=asked-many',
    })
    const url = new URL(href)
    expect(url.origin + url.pathname).toBe(
      'https://docs.google.com/forms/d/e/1FAIpQLSf7d8xCAz682vR3WLRVTxqqbWiFXLd6ShZpOnsXXTmAbPFcUA/viewform',
    )
    expect(JSON.parse(url.searchParams.get('entry.1302713624')!)).toEqual({
      userId: 'u1',
      itemId: 'a1,r1',
      url: 'https://cofacts.tw/replies?status=asked-many',
    })
    expect(url.searchParams.get('entry.511781180')).toBe('articleReplyFeedback')
  })
})
