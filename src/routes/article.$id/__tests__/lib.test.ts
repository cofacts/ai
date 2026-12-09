import { describe, expect, it } from 'vitest'

import {
  categoryVoteShares,
  findOwnReplyRequest,
  getQuickNavItems,
  isCategoryDisputed,
  replyAnchorId,
  visibleReplyRequests,
} from '../-lib'

describe('getQuickNavItems', () => {
  it('lists AI 自動分析 only while there is no reply', () => {
    expect(getQuickNavItems({ replyCount: 0 }).map((item) => item.id)).toEqual([
      'original',
      'replies',
      'ai-analysis',
      'similar',
    ])
    expect(getQuickNavItems({ replyCount: 2 }).map((item) => item.id)).toEqual([
      'original',
      'replies',
      'similar',
    ])
  })

  it('counts the replies in the 查核回應 entry', () => {
    expect(
      getQuickNavItems({ replyCount: 2 }).find((item) => item.id === 'replies')
        ?.label,
    ).toBe('查核回應 (2)')
  })

  it('lists 相似可疑訊息與組合 only in the mobile row', () => {
    expect(
      getQuickNavItems({ replyCount: 2 })
        .filter((item) => item.mobileOnly)
        .map((item) => item.id),
    ).toEqual(['similar'])
  })
})

describe('replyAnchorId', () => {
  it('is the #reply-:replyId anchor', () => {
    expect(replyAnchorId('abc')).toBe('reply-abc')
  })
})

describe('isCategoryDisputed', () => {
  it('is true only when disagreements outnumber agreements', () => {
    expect(
      isCategoryDisputed({
        positiveFeedbackCount: 1,
        negativeFeedbackCount: 2,
      }),
    ).toBe(true)
    expect(
      isCategoryDisputed({
        positiveFeedbackCount: 2,
        negativeFeedbackCount: 2,
      }),
    ).toBe(false)
    expect(isCategoryDisputed({})).toBe(false)
  })
})

describe('categoryVoteShares', () => {
  it('is null before anyone votes', () => {
    expect(categoryVoteShares({ positiveFeedbackCount: 0 })).toBeNull()
  })

  it('rounds each share down, as rumors-site does', () => {
    expect(
      categoryVoteShares({
        positiveFeedbackCount: 2,
        negativeFeedbackCount: 1,
      }),
    ).toEqual({ agree: 66, disagree: 33 })
  })
})

describe('visibleReplyRequests', () => {
  const vetted = {
    reason: '有人查過了',
    positiveFeedbackCount: 2,
    negativeFeedbackCount: 1,
  }
  const unvetted = {
    reason: '沒人評價',
    positiveFeedbackCount: 0,
    negativeFeedbackCount: 0,
  }
  const disliked = {
    reason: '廣告',
    positiveFeedbackCount: 1,
    negativeFeedbackCount: 3,
  }
  const blank = { reason: '  \n ', positiveFeedbackCount: 5 }

  it('shows a logged-out visitor only those with more 有幫助 than 沒幫助', () => {
    expect(
      visibleReplyRequests([unvetted, vetted, disliked, blank, null], {
        loggedIn: false,
      }),
    ).toEqual([vetted])
  })

  it('shows a logged-in user every one with a reason, in order', () => {
    expect(
      visibleReplyRequests([unvetted, vetted, disliked, blank, null], {
        loggedIn: true,
      }),
    ).toEqual([unvetted, vetted, disliked])
  })

  it('is empty without any', () => {
    expect(visibleReplyRequests(null, { loggedIn: true })).toEqual([])
  })
})

describe('findOwnReplyRequest', () => {
  const mine = { reason: '我的', user: { id: 'me' } }
  const theirs = { reason: '別人的', user: { id: 'other' } }

  it('finds the one the viewer wrote', () => {
    expect(findOwnReplyRequest([theirs, mine], 'me')).toBe(mine)
  })

  it('finds nothing when logged out', () => {
    expect(findOwnReplyRequest([theirs, mine], null)).toBeUndefined()
  })
})
