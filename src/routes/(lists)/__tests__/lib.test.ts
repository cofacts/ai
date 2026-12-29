import { describe, expect, it } from 'vitest'

import {
  articleListVariables,
  hoaxForYouVariables,
  needsVisitor,
  replyListVariables,
  searchArticleVariables,
  searchReplyVariables,
  toggleStatus,
} from '../-lib'
import {
  articleListSearchSchema,
  hoaxForYouSearchSchema,
  replyListSearchSchema,
  searchPageSearchSchema,
} from '@/lib/search-params'

const parse = (search: Record<string, string>) =>
  articleListSearchSchema.parse(search)

describe('articleListVariables', () => {
  it('with nothing chosen, lists everything, most recently reported first', () => {
    expect(articleListVariables(parse({}), { userId: undefined })).toEqual({
      filter: {},
      orderBy: [{ lastRequestedAt: 'DESC' }],
    })
  })

  it('maps 篩選條件 as rumors-site does', () => {
    const { filter } = articleListVariables(
      parse({ status: 'asked-many,replied-many,has-useful-reply' }),
      { userId: undefined },
    )
    expect(filter).toEqual({
      replyRequestCount: { GTE: 2 },
      replyCount: { GTE: 3 },
      hasArticleReplyWithMorePositiveFeedback: true,
    })
    expect(
      articleListVariables(parse({ status: 'no-reply' }), { userId: undefined })
        .filter,
    ).toEqual({ replyCount: { EQ: 0 } })
  })

  it('skips only the statuses about the visitor when nobody is logged in', () => {
    const search = parse({
      status: 'asked-once,replied-by-me,reported-by-me',
    })
    expect(articleListVariables(search, { userId: undefined }).filter).toEqual({
      replyRequestCount: { EQ: 1 },
    })
    expect(articleListVariables(search, { userId: 'u1' }).filter).toEqual({
      replyRequestCount: { EQ: 1 },
      articleRepliesFrom: { userId: 'u1', exists: true },
      selfOnly: true,
    })
    expect(
      articleListVariables(parse({ status: 'not-replied-by-me' }), {
        userId: 'u1',
      }).filter,
    ).toEqual({ articleRepliesFrom: { userId: 'u1', exists: false } })
  })

  it('names the author instead of selfOnly in a feed', () => {
    const search = parse({ status: 'reported-by-me' })
    expect(
      articleListVariables(search, { userId: 'u1', forFeed: true }).filter,
    ).toEqual({ userId: 'u1' })
    expect(
      articleListVariables(search, { userId: undefined, forFeed: true }).filter,
    ).toEqual({})
  })

  it('maps 被認為, 格式 and 主題 to the API values', () => {
    const { filter } = articleListVariables(
      parse({
        replyType: 'rumor,not-article',
        media: 'image,video',
        topic: 'c2,c1',
      }),
      { userId: undefined },
    )
    expect(filter).toEqual({
      articleReply: { replyTypes: ['RUMOR', 'NOT_ARTICLE'] },
      articleTypes: ['IMAGE', 'VIDEO'],
      categoryIds: ['c1', 'c2'],
    })
  })

  it('filters 時間 on when the message was first reported', () => {
    expect(
      articleListVariables(parse({ period: '7d' }), { userId: undefined })
        .filter.createdAt,
    ).toEqual({ GTE: 'now+8h-7d/d-8h' })
    expect(
      articleListVariables(parse({ from: '2026-11-01', to: '2026-11-30' }), {
        userId: undefined,
      }).filter.createdAt,
    ).toEqual({
      GTE: '2026-11-01T00:00:00.000+08:00',
      LTE: '2026-11-30T23:59:59.999+08:00',
    })
  })

  it.each([
    ['most-requested', { replyRequestCount: 'DESC' }],
    ['last-replied', { lastRepliedAt: 'DESC' }],
  ])('sorts %s', (sort, orderBy) => {
    expect(
      articleListVariables(parse({ sort }), { userId: undefined }).orderBy,
    ).toEqual([orderBy])
  })
})

describe('replyListVariables', () => {
  const parseReplies = (search: Record<string, string>) =>
    replyListSearchSchema.parse(search)

  it('with nothing chosen, lists the messages that have a reply, most recently fact-checked first', () => {
    expect(replyListVariables(parseReplies({}), { userId: undefined })).toEqual(
      {
        filter: { replyCount: { GTE: 1 } },
        orderBy: [{ lastRepliedAt: 'DESC' }],
      },
    )
  })

  it('多份查核 narrows the reply count instead of adding to it', () => {
    expect(
      replyListVariables(parseReplies({ status: 'replied-many' }), {
        userId: undefined,
      }).filter,
    ).toEqual({ replyCount: { GTE: 3 } })
  })

  it('maps the other filters as /articles does', () => {
    expect(
      replyListVariables(
        parseReplies({
          status: 'asked-once,not-replied-by-me',
          replyType: 'rumor',
          media: 'image',
          topic: 'c1',
        }),
        { userId: 'u1' },
      ).filter,
    ).toEqual({
      replyCount: { GTE: 1 },
      replyRequestCount: { EQ: 1 },
      articleRepliesFrom: { userId: 'u1', exists: false },
      articleReply: { replyTypes: ['RUMOR'] },
      articleTypes: ['IMAGE'],
      categoryIds: ['c1'],
    })
  })

  it('filters 時間 on when the message was fact-checked', () => {
    const { filter } = replyListVariables(parseReplies({ period: '1d' }), {
      userId: undefined,
    })
    expect(filter.repliedAt).toEqual({ GTE: 'now+8h-1d/d-8h' })
    expect(filter.createdAt).toBeUndefined()
  })

  it.each([
    ['last-requested', { lastRequestedAt: 'DESC' }],
    ['most-requested', { replyRequestCount: 'DESC' }],
  ])('sorts %s', (sort, orderBy) => {
    expect(
      replyListVariables(parseReplies({ sort }), { userId: undefined }).orderBy,
    ).toEqual([orderBy])
  })
})

describe('needsVisitor', () => {
  it('is true only with a status about the visitor', () => {
    expect(needsVisitor(parse({ status: 'asked-once' }))).toBe(false)
    expect(needsVisitor(parse({ status: 'not-replied-by-me' }))).toBe(true)
  })
})

describe('toggleStatus', () => {
  it('adds and removes a status', () => {
    expect(toggleStatus([], 'replied-many')).toEqual(['replied-many'])
    expect(toggleStatus(['replied-many'], 'replied-many')).toEqual([])
  })

  it('selecting one of an exclusive pair unselects the other', () => {
    expect(toggleStatus(['asked-once', 'replied-many'], 'asked-many')).toEqual([
      'replied-many',
      'asked-many',
    ])
    expect(toggleStatus(['replied-many'], 'no-reply')).toEqual(['no-reply'])
    expect(toggleStatus(['has-useful-reply'], 'no-useful-reply')).toEqual([
      'no-useful-reply',
    ])
  })
})

describe('hoaxForYouVariables', () => {
  const variables = (search: Record<string, string>) =>
    hoaxForYouVariables(hoaxForYouSearchSchema.parse(search))

  it('lists messages reported twice or more without a useful reply, most recently reported first', () => {
    expect(variables({})).toEqual({
      filter: {
        replyRequestCount: { GTE: 2 },
        hasArticleReplyWithMorePositiveFeedback: false,
      },
      orderBy: [{ lastRequestedAt: 'DESC' }],
    })
  })

  it('adds 主題 and filters 時間 by when the message was first reported', () => {
    const { filter } = variables({
      topic: 't1,t2',
      from: '2026-12-01',
      to: '2026-12-05',
    })
    expect(filter.categoryIds).toEqual(['t1', 't2'])
    expect(filter.createdAt).toEqual({
      GTE: '2026-12-01T00:00:00.000+08:00',
      LTE: '2026-12-05T23:59:59.999+08:00',
    })
  })

  it('ignores the other lists’ filters and sorts, so the fixed ones stay', () => {
    expect(
      variables({
        status: 'asked-once,has-useful-reply',
        sort: 'most-requested',
        media: 'image',
      }),
    ).toEqual(variables({}))
  })
})

describe('searchArticleVariables', () => {
  const search = (params: Record<string, string>) =>
    searchPageSearchSchema.parse(params)
  const LIKE = { like: '疫苗 有毒', minimumShouldMatch: '1' }

  it('searches the whole text by words and meaning, best match first', () => {
    expect(
      searchArticleVariables(search({ q: '疫苗  有毒' }), {
        userId: undefined,
      }),
    ).toEqual({
      filter: { moreLikeThis: LIKE, embedding: {} },
      orderBy: [{ _score: 'DESC' }],
    })
  })

  it('adds the filters /articles has, with 時間 on createdAt', () => {
    const { filter } = searchArticleVariables(
      search({
        q: '疫苗 有毒',
        status: 'asked-many,replied-by-me',
        replyType: 'rumor',
        topic: 't1',
        period: '7d',
      }),
      { userId: 'u1' },
    )
    expect(filter).toEqual({
      moreLikeThis: LIKE,
      embedding: {},
      replyRequestCount: { GTE: 2 },
      articleRepliesFrom: { userId: 'u1', exists: true },
      articleReply: { replyTypes: ['RUMOR'] },
      categoryIds: ['t1'],
      createdAt: { GTE: expect.any(String) },
    })
  })
})

describe('searchReplyVariables', () => {
  const search = (params: Record<string, string>) =>
    searchPageSearchSchema.parse({ type: 'replies', ...params })

  it('searches replies by words only, best match first', () => {
    expect(
      searchReplyVariables(search({ q: '口罩' }), { loggedIn: false }),
    ).toEqual({
      filter: { moreLikeThis: { like: '口罩', minimumShouldMatch: '1' } },
      orderBy: [{ _score: 'DESC' }],
    })
  })

  it("filters by the reply's own type, and 我查核過的 only with a login", () => {
    const params = search({
      q: '口罩',
      status: 'replied-by-me',
      replyType: 'rumor,not-article',
      period: '1d',
    })
    expect(searchReplyVariables(params, { loggedIn: true }).filter).toEqual({
      moreLikeThis: { like: '口罩', minimumShouldMatch: '1' },
      types: ['RUMOR', 'NOT_ARTICLE'],
      selfOnly: true,
      createdAt: { GTE: expect.any(String) },
    })
    expect(
      searchReplyVariables(params, { loggedIn: false }).filter,
    ).not.toHaveProperty('selfOnly')
  })
})
