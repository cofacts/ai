import { describe, expect, it } from 'vitest'

import { canReportAbuse, getSpamReportUrl } from '../spamReport'

describe('getSpamReportUrl', () => {
  it('prefills the form as rumors-site does', () => {
    const url = new URL(
      getSpamReportUrl({
        itemType: 'replyRequest',
        itemId: 'a1',
        userId: 'u1',
        pageUrl: 'https://cofacts.tw/article/a1',
      }),
    )
    expect(url.origin + url.pathname).toBe(
      'https://docs.google.com/forms/d/e/1FAIpQLSf7d8xCAz682vR3WLRVTxqqbWiFXLd6ShZpOnsXXTmAbPFcUA/viewform',
    )
    expect(url.searchParams.get('usp')).toBe('pp_url')
    expect(JSON.parse(url.searchParams.get('entry.1302713624')!)).toEqual({
      userId: 'u1',
      itemId: 'a1',
      url: 'https://cofacts.tw/article/a1',
    })
    expect(url.searchParams.get('entry.511781180')).toBe('replyRequest')
  })
})

describe('canReportAbuse', () => {
  it('lets a logged-in user report someone else only', () => {
    expect(canReportAbuse('me', 'other')).toBe(true)
    expect(canReportAbuse('me', 'me')).toBe(false)
    expect(canReportAbuse(null, 'other')).toBe(false)
  })

  it('lets one report an item whose author is unknown', () => {
    expect(canReportAbuse('me', undefined)).toBe(true)
  })
})
