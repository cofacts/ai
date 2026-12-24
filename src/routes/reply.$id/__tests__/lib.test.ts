import { describe, expect, it } from 'vitest'

import {
  getReplyHead,
  isOnBlockedOnly,
  isUsageListCapped,
  splitReplyUsages,
} from '../-lib'

describe('splitReplyUsages', () => {
  const usage = (articleId: string, status: string, createdAt: string) => ({
    articleId,
    status,
    createdAt,
  })

  it('takes the earliest NORMAL or DELETED link as the original, and lists the other NORMAL ones newest first', () => {
    const first = usage('a1', 'DELETED', '2026-01-01T00:00:00Z')
    const blocked = usage('a0', 'BLOCKED', '2025-01-01T00:00:00Z')
    const older = usage('a2', 'NORMAL', '2026-02-01T00:00:00Z')
    const newer = usage('a3', 'NORMAL', '2026-03-01T00:00:00Z')
    const deleted = usage('a4', 'DELETED', '2026-04-01T00:00:00Z')

    expect(splitReplyUsages([older, blocked, newer, first, deleted])).toEqual({
      original: first,
      others: [newer, older],
    })
  })

  it('has no original when every link is BLOCKED', () => {
    expect(
      splitReplyUsages([usage('a1', 'BLOCKED', '2026-01-01T00:00:00Z')]),
    ).toEqual({ original: undefined, others: [] })
  })
})

describe('isOnBlockedOnly', () => {
  it('is true only when every link is BLOCKED: a deleted reply is not hidden', () => {
    const on = (...statuses: Array<string>) =>
      isOnBlockedOnly(statuses.map((status) => ({ status })))
    expect(on('BLOCKED', 'BLOCKED')).toBe(true)
    expect(on('BLOCKED', 'NORMAL')).toBe(false)
    expect(on('BLOCKED', 'DELETED')).toBe(false)
    expect(on('DELETED')).toBe(false)
  })
})

describe('isUsageListCapped', () => {
  it('is capped when rumors-api returned its maximum of 10 links', () => {
    expect(isUsageListCapped(Array(9).fill({ status: 'NORMAL' }))).toBe(false)
    expect(isUsageListCapped(Array(10).fill({ status: 'BLOCKED' }))).toBe(true)
  })
})

describe('getReplyHead', () => {
  const url = 'https://cofacts.tw/reply/r1'

  it('titles the page with the start of the reply, on one line', () => {
    const head = getReplyHead({
      text: '假的。\n\n雨水不會傳播病毒。',
      url,
      hidden: false,
      siteName: 'Cofacts 真的假的',
    })
    expect(head.meta[0]).toEqual({
      title: '假的。 雨水不會傳播病毒。 | Cofacts 真的假的',
    })
    expect(head.links).toEqual([{ rel: 'canonical', href: url }])
  })

  it('keeps a hidden reply out of the head and out of search engines', () => {
    const head = getReplyHead({
      text: '詐騙廣告',
      url,
      hidden: true,
      siteName: 'Cofacts',
    })
    expect(JSON.stringify(head)).not.toContain('詐騙廣告')
    expect(head.meta).toContainEqual({
      name: 'robots',
      content: 'noindex, nofollow',
    })
  })
})
