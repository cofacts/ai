import { describe, expect, it } from 'vitest'

import {
  categoryVoteShares,
  findOwnReplyRequest,
  getArticleHead,
  getQuickNavItems,
  isCategoryDisputed,
  ogImageVersion,
  ogReplyTypeCounts,
  replyAnchorId,
  replyShareText,
  splitArticleReplies,
  summarizeText,
  visibleReplyRequests,
} from '../-lib'

describe('getQuickNavItems', () => {
  it('lists AI 自動分析 whenever there is an AI reply, replies or not', () => {
    for (const replyCount of [0, 2]) {
      expect(
        getQuickNavItems({ replyCount, hasAiReply: true }).map(
          (item) => item.id,
        ),
      ).toEqual(['original', 'replies', 'ai-analysis', 'similar'])
    }
    expect(
      getQuickNavItems({ replyCount: 0, hasAiReply: false }).map(
        (item) => item.id,
      ),
    ).toEqual(['original', 'replies', 'similar'])
  })

  it('counts the replies in the 查核回應 entry', () => {
    expect(
      getQuickNavItems({ replyCount: 2, hasAiReply: false }).find(
        (item) => item.id === 'replies',
      )?.label,
    ).toBe('查核回應 (2)')
  })

  it('lists 相似可疑訊息與組合 only in the mobile row', () => {
    expect(
      getQuickNavItems({ replyCount: 2, hasAiReply: false })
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

describe('getArticleHead', () => {
  const url = 'https://example.test/article/abc'
  const imageUrl = 'https://example.test/article/abc/og.png?v=1x2y3z'
  const content = (head: ReturnType<typeof getArticleHead>, key: string) =>
    head.meta.find(
      (tag) =>
        ('property' in tag && tag.property === key) ||
        ('name' in tag && tag.name === key),
    )

  it('describes the message for share previews', () => {
    const head = getArticleHead({
      title: '喝溫開水可以預防新冠肺炎',
      description: '喝溫開水可以預防新冠肺炎，請轉發給家人！',
      url,
      imageUrl,
      replyTypeCounts: [
        { type: 'RUMOR', count: 2 },
        { type: 'NOT_ARTICLE', count: 1 },
      ],
      blocked: false,
    })
    expect(head.meta[0]).toEqual({
      title: '喝溫開水可以預防新冠肺炎 | Cofacts 真的假的',
    })
    expect(content(head, 'og:title')).toMatchObject({
      content: '喝溫開水可以預防新冠肺炎',
    })
    expect(content(head, 'og:description')).toMatchObject({
      content: '喝溫開水可以預防新冠肺炎，請轉發給家人！',
    })
    expect(content(head, 'og:type')).toMatchObject({ content: 'article' })
    expect(content(head, 'og:site_name')).toMatchObject({
      content: 'Cofacts 真的假的',
    })
    expect(content(head, 'og:url')).toMatchObject({ content: url })
    expect(content(head, 'og:image')).toMatchObject({ content: imageUrl })
    expect(content(head, 'og:image:width')).toMatchObject({ content: '1200' })
    expect(content(head, 'og:image:height')).toMatchObject({ content: '630' })
    expect(content(head, 'og:image:alt')).toMatchObject({
      content:
        '喝溫開水可以預防新冠肺炎（2 人認為含有不實訊息、1 人認為不在查證範圍）',
    })
    expect(content(head, 'twitter:card')).toMatchObject({
      content: 'summary_large_image',
    })
    expect(head.links).toEqual([{ rel: 'canonical', href: url }])
  })

  it('falls back to 可疑訊息 and leaves out the description without text', () => {
    const head = getArticleHead({
      title: '',
      description: '',
      url,
      imageUrl,
      replyTypeCounts: [],
      blocked: false,
    })
    expect(content(head, 'og:title')).toMatchObject({ content: '可疑訊息' })
    expect(content(head, 'og:image:alt')).toMatchObject({
      content: '可疑訊息（還沒有人回應這則訊息）',
    })
    expect(content(head, 'description')).toBeUndefined()
    expect(content(head, 'og:description')).toBeUndefined()
  })

  it('keeps the text of a blocked article out of the head', () => {
    const head = getArticleHead({
      title: '加我 LINE ID 領補助',
      description: '加我 LINE ID 領補助，名額有限',
      url,
      imageUrl,
      replyTypeCounts: [{ type: 'RUMOR', count: 1 }],
      blocked: true,
    })
    expect(head.meta[0]).toEqual({ title: '可疑訊息 | Cofacts 真的假的' })
    expect(content(head, 'og:title')).toMatchObject({ content: '可疑訊息' })
    expect(content(head, 'og:image:alt')).toMatchObject({
      content: '可疑訊息（1 人認為含有不實訊息）',
    })
    expect(content(head, 'description')).toBeUndefined()
    expect(content(head, 'og:description')).toBeUndefined()
    expect(JSON.stringify(head)).not.toContain('LINE')
  })
})

describe('summarizeText', () => {
  it("puts an OCR'd message on one line", () => {
    expect(summarizeText('f\nfacebook\n工作證\n  WORK CARD ', 60)).toBe(
      'f facebook 工作證 WORK CARD',
    )
  })

  it('cuts by character, not by UTF-16 unit', () => {
    expect(summarizeText('😀😀😀', 2)).toBe('😀😀')
  })

  it('is empty without text', () => {
    expect(summarizeText(null, 60)).toBe('')
  })
})

describe('ogReplyTypeCounts', () => {
  it('is empty without a reply', () => {
    expect(ogReplyTypeCounts([])).toEqual([])
  })

  it('lists every reply type, most first', () => {
    expect(
      ogReplyTypeCounts(['RUMOR', 'NOT_ARTICLE', 'NOT_ARTICLE', null]),
    ).toEqual([
      { type: 'NOT_ARTICLE', count: 2 },
      { type: 'RUMOR', count: 1 },
    ])
  })

  it('gives a tie to RUMOR first', () => {
    expect(ogReplyTypeCounts(['OPINIONATED', 'NOT_RUMOR', 'RUMOR'])).toEqual([
      { type: 'RUMOR', count: 1 },
      { type: 'NOT_RUMOR', count: 1 },
      { type: 'OPINIONATED', count: 1 },
    ])
  })
})

describe('ogImageVersion', () => {
  const base = {
    status: 'NORMAL',
    replyTypes: ['RUMOR'],
    replyRequestCount: 3,
  }

  it('is short and URL-safe', () => {
    expect(ogImageVersion(base)).toMatch(/^[0-9a-z]{1,7}$/)
  })

  it('stays the same while the card does', () => {
    expect(
      ogImageVersion({ ...base, replyTypes: ['NOT_ARTICLE', 'RUMOR'] }),
    ).toBe(ogImageVersion({ ...base, replyTypes: ['RUMOR', 'NOT_ARTICLE'] }))
  })

  it('changes with what the card shows', () => {
    const version = ogImageVersion(base)
    expect(ogImageVersion({ ...base, replyTypes: [] })).not.toBe(version)
    expect(ogImageVersion({ ...base, replyRequestCount: 4 })).not.toBe(version)
    expect(ogImageVersion({ ...base, status: 'BLOCKED' })).not.toBe(version)
  })

  it('changes when the count of a reply type does, not only the most common one', () => {
    expect(
      ogImageVersion({
        ...base,
        replyTypes: ['RUMOR', 'RUMOR', 'NOT_ARTICLE'],
      }),
    ).not.toBe(
      ogImageVersion({ ...base, replyTypes: ['RUMOR', 'NOT_ARTICLE'] }),
    )
  })
})
