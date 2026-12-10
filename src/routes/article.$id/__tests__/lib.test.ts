import { describe, expect, it } from 'vitest'

import {
  categoryVoteShares,
  getQuickNavItems,
  isCategoryDisputed,
  replyAnchorId,
  replyShareText,
  splitArticleReplies,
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

describe('splitArticleReplies', () => {
  it('lists NORMAL replies and keeps DELETED ones apart, in order', () => {
    const a = { status: 'NORMAL' }
    const b = { status: 'DELETED' }
    const c = { status: 'NORMAL' }
    const d = { status: 'BLOCKED' }
    expect(splitArticleReplies([a, b, c, d])).toEqual({
      normal: [a, c],
      deleted: [b],
    })
  })
})

describe('replyShareText', () => {
  const articleUrl = 'https://cofacts.tw/article/a1'

  it('writes the result, reason, link, references and license', () => {
    expect(
      replyShareText({
        type: 'RUMOR',
        text: ' 雨水不會傳播病毒。\n',
        reference: 'https://example.test/source',
        articleUrl,
      }),
    ).toBe(
      '含有不實訊息\n' +
        '【理由】雨水不會傳播病毒。\n' +
        '↓詳細解釋↓\n' +
        'https://cofacts.tw/article/a1\n' +
        '↓資料佐證↓\n' +
        'https://example.test/source\n' +
        '--\n' +
        'ℹ️ 此資訊取自「Cofacts 真的假的」訊息回報機器人與查證協作社群，採 CC BY-SA 4.0 授權提供。若欲補充資訊請訪問 Cofacts LINE bot https://line.me/R/ti/p/%40cofacts 。\n',
    )
  })

  it('titles the references of an opinion 不同意見出處, and gives NOT_ARTICLE none', () => {
    expect(
      replyShareText({
        type: 'OPINIONATED',
        text: 'x',
        reference: null,
        articleUrl,
      }),
    ).toContain('↓不同意見出處↓\n\n')
    const notArticle = replyShareText({
      type: 'NOT_ARTICLE',
      text: 'x',
      reference: 'ignored',
      articleUrl,
    })
    expect(notArticle).not.toContain('ignored')
    expect(notArticle).not.toContain('↓資料佐證↓')
  })
})
