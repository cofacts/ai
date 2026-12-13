import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'

import { parseSearch, stringifySearch } from '../../urlSearch'
import {
  articleListDefaults,
  articleListSearch,
  articleListSearchSchema,
  hoaxForYouSearch,
  hoaxForYouSearchSchema,
  replyListSearch,
  replyListSearchSchema,
  searchPageSearch,
  searchPageSearchSchema,
  userByIdSearch,
  userPageSearch,
  userPageSearchSchema,
} from '../pages'
import type { z } from 'zod'
import type { ArticleListSearch } from '../pages'

// What a route sees for a given address bar: the router's parser, then the page's schema.
const fromUrl = <T>(schema: { parse: (v: unknown) => T }, url: string) =>
  schema.parse(parseSearch(url))
const articles = (input: unknown) => articleListSearchSchema.parse(input)

const ARTICLE_DEFAULTS = {
  status: [],
  replyType: [],
  media: [],
  topic: [],
  sort: 'last-requested',
}

describe('defaults', () => {
  it('an empty search gives every default', () => {
    expect(articles({})).toEqual(ARTICLE_DEFAULTS)
    expect(articleListDefaults).toEqual(ARTICLE_DEFAULTS)
  })

  it('each page has its own', () => {
    expect(replyListSearchSchema.parse({})).toEqual({
      status: [],
      replyType: [],
      media: [],
      topic: [],
      sort: 'last-replied',
    })
    expect(hoaxForYouSearchSchema.parse({})).toEqual({
      topic: [],
    })
    expect(searchPageSearchSchema.parse({})).toEqual({
      q: '',
      type: 'messages',
      status: [],
      replyType: [],
      topic: [],
    })
    expect(userPageSearchSchema.parse({})).toEqual({
      tab: 'replies',
      replyType: [],
      media: [],
      topic: [],
      sort: 'my-reply',
    })
  })
})

describe('/articles', () => {
  it('reads each condition from the address bar', () => {
    expect(
      fromUrl(
        articleListSearchSchema,
        '?status=asked-many,no-useful-reply&replyType=rumor,not-rumor&media=image&topic=abc,def&period=7d&sort=most-requested',
      ),
    ).toEqual({
      status: ['asked-many', 'no-useful-reply'],
      replyType: ['rumor', 'not-rumor'],
      media: ['image'],
      topic: ['abc', 'def'],
      period: '7d',
      sort: 'most-requested',
    })
  })

  it('reads a link that sets every kind of field', () => {
    expect(
      fromUrl(
        articleListSearchSchema,
        '?status=no-reply,asked-many&replyType=rumor&period=7d&sort=most-requested',
      ),
    ).toMatchObject({
      status: ['asked-many', 'no-reply'],
      replyType: ['rumor'],
      period: '7d',
      sort: 'most-requested',
    })
  })

  it.each([
    ['unknown values', { status: 'nope', sort: 'nope', period: 'nope' }],
    ['wrong case', { status: 'Replied-Many', sort: 'MOST-REQUESTED' }],
    ['numbers and booleans', { status: 1, sort: true, period: 7 }],
    ['null and objects', { status: null, replyType: { a: 1 }, sort: { a: 1 } }],
    ['a keyword, which only /search takes', { q: '疫苗' }],
    [
      'rumors-site params',
      { filters: 'NO_REPLY', types: 'RUMOR', orderBy: 'replyRequestCount' },
    ],
    [
      'the old names of this PR',
      { range: 'week', articleType: 'image', sort: 'most-reported' },
    ],
  ])('%s fall back instead of throwing', (_name, input) => {
    expect(articles(input)).toEqual(ARTICLE_DEFAULTS)
  })

  it.each([undefined, null, 'text', 42, []])(
    'a whole search of %j does not throw',
    (input) => {
      expect(() => articleListSearchSchema.safeParse(input)).not.toThrow()
    },
  )

  it('drops unknown params, __proto__ included', () => {
    expect(
      fromUrl(articleListSearchSchema, '?utm_source=x&page=3&__proto__=x'),
    ).toEqual(ARTICLE_DEFAULTS)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('a repeated key that holds one value takes the first', () => {
    expect(
      fromUrl(
        articleListSearchSchema,
        '?sort=most-requested&sort=x&period=1d&period=7d',
      ),
    ).toMatchObject({ sort: 'most-requested', period: '1d' })
    expect(fromUrl(searchPageSearchSchema, '?q=a&q=b').q).toBe('a')
  })

  it('custom days stand on their own and win over period', () => {
    expect(articles({ from: '2026-10-01', to: '2026-10-31' })).toMatchObject({
      from: '2026-10-01',
      to: '2026-10-31',
    })
    expect(articles({ to: '2026-10-01' })).toMatchObject({ to: '2026-10-01' })
    const both = articles({ period: '7d', from: '2026-10-01' })
    expect(both).toMatchObject({ from: '2026-10-01' })
    expect(both.period).toBeUndefined()
  })

  it.each([
    ['bad days', { from: 'x', to: '2026-02-31' }],
    ['from after to', { from: '2026-11-01', to: '2026-10-01' }],
  ])('a custom range with %s is no range', (_n, input) => {
    expect(articles(input)).toEqual(ARTICLE_DEFAULTS)
  })

  it('from after to leaves period in charge', () => {
    expect(
      articles({ period: '30d', from: '2026-11-01', to: '2026-10-01' }),
    ).toMatchObject({ period: '30d', from: undefined, to: undefined })
  })

  it('the time keys are always present, so a rejected value cannot show through', () => {
    const parsed = fromUrl(articleListSearchSchema, '?from=garbage&period=1y')
    expect(Object.keys(parsed)).toEqual(
      expect.arrayContaining(['period', 'from', 'to']),
    )
    expect(parsed).toMatchObject({
      period: undefined,
      from: undefined,
      to: undefined,
    })
  })
})

describe('/replies', () => {
  it('offers 格式 but neither a keyword, 我送出的 nor no-reply', () => {
    const parsed = replyListSearchSchema.parse({
      q: 'x',
      media: 'text',
      status: 'reported-by-me,no-reply,replied-many',
    })
    expect(parsed).not.toHaveProperty('q')
    expect(parsed.media).toEqual(['text'])
    expect(parsed.status).toEqual(['replied-many'])
  })

  it('sorts by the latest reply unless asked otherwise', () => {
    expect(replyListSearchSchema.parse({ sort: 'most-requested' }).sort).toBe(
      'most-requested',
    )
    expect(replyListSearchSchema.parse({ sort: 'my-reply' }).sort).toBe(
      'last-replied',
    )
  })
})

describe('/hoax-for-you', () => {
  it('takes only topics and time', () => {
    expect(
      hoaxForYouSearchSchema.parse({
        topic: 'a',
        period: '1d',
        status: 'replied-many',
        sort: 'most-requested',
      }),
    ).toMatchObject({ topic: ['a'], period: '1d' })
    expect(
      Object.keys(
        hoaxForYouSearchSchema.parse({ status: 'x', sort: 'y' }),
      ).sort(),
    ).toEqual(['from', 'period', 'to', 'topic'])
  })
})

describe('/search', () => {
  it('keeps rumors-site’s type values', () => {
    expect(fromUrl(searchPageSearchSchema, '?q=x&type=replies').type).toBe(
      'replies',
    )
    expect(fromUrl(searchPageSearchSchema, '?q=x&type=bogus').type).toBe(
      'messages',
    )
  })

  it('searching replies keeps only 我查核過的 and no topic', () => {
    expect(
      searchPageSearchSchema.parse({
        type: 'replies',
        status: 'replied-by-me,asked-once',
        topic: 'a',
        replyType: 'rumor',
      }),
    ).toMatchObject({
      status: ['replied-by-me'],
      topic: [],
      replyType: ['rumor'],
    })
  })

  it('searching messages offers every condition', () => {
    expect(
      searchPageSearchSchema.parse({ status: 'reported-by-me', topic: 'a' }),
    ).toMatchObject({ status: ['reported-by-me'], topic: ['a'] })
  })
})

describe('user page', () => {
  it('reads the replies tab’s conditions', () => {
    expect(
      userPageSearchSchema.parse({
        sort: 'most-requested',
        media: 'image',
      }),
    ).toMatchObject({
      tab: 'replies',
      sort: 'most-requested',
      media: ['image'],
    })
  })

  it('the comments tab keeps only 時間', () => {
    expect(
      userPageSearchSchema.parse({
        tab: 'comments',
        sort: 'most-requested',
        topic: 'a',
        replyType: 'rumor',
        from: '2026-10-01',
      }),
    ).toEqual({
      tab: 'comments',
      replyType: [],
      media: [],
      topic: [],
      from: '2026-10-01',
      sort: 'my-reply',
    })
    expect(
      userPageSearchSchema.parse({ tab: 'comments', period: '7d' }).period,
    ).toBe('7d')
  })
})

describe('shareable links', () => {
  // What the route's search middleware passes on for a parsed search.
  const stripDefaults = (search: ArticleListSearch) =>
    articleListSearch.search.middlewares[0]!({ search, next: (s) => s })
  const linkFor = (url: string) =>
    stringifySearch(stripDefaults(fromUrl(articleListSearchSchema, url)))

  it.each([
    '',
    '?replyType=rumor,not-rumor&from=2026-10-01&to=2026-10-31',
    '?status=bogus,replied-many&topic=123,abc&sort=most-requested&period=30d',
    '?topic=%E0%A4%A&from=x',
    '?topic=12345678901234567890',
    '?topic=a%2Cb%20%22c%22',
  ])('parse → link → parse is stable: %s', (url) => {
    const first = fromUrl(articleListSearchSchema, url)
    expect(fromUrl(articleListSearchSchema, linkFor(url))).toEqual(first)
    expect(linkFor(linkFor(url))).toBe(linkFor(url))
  })

  it('a link carries only what differs from the defaults', () => {
    expect(linkFor('?replyType=rumor&sort=last-requested')).toBe(
      '?replyType=rumor',
    )
    expect(stripDefaults(articleListDefaults)).toEqual({})
  })
})

describe('through the router', () => {
  // The router lays the parsed search over the raw query, and links start from that. These go
  // through a real router, which the schema-only tests above cannot see.
  const routerAt = (url: string) => {
    const root = createRootRoute()
    const page = createRoute({
      getParentRoute: () => root,
      path: '/articles',
      ...articleListSearch,
    })
    return createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: [url] }),
      parseSearch,
      stringifySearch,
    })
  }
  const BAD =
    '/articles?from=garbage&to=2026-10-01&period=1y&utm_source=x&q=a&sort=most-requested&sort=x&status=asked-once,asked-many,replied-many'

  it('a rejected value does not reach the page', () => {
    const router = routerAt(BAD)
    const search = router.matchRoutes(router.state.location).at(-1)!
      .search as Record<string, unknown>
    expect(search).toMatchObject({
      from: undefined,
      to: '2026-10-01',
      period: undefined,
      sort: 'most-requested',
      status: ['replied-many'],
    })
  })

  it('a link built from the current search keeps good values and params not ours', () => {
    const router = routerAt(BAD)
    const { href } = router.buildLocation({
      to: '/articles',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        media: ['video'],
      }),
    } as never)
    // `q` is not a param of /articles, so like `utm_source` it is left alone.
    expect(href).toBe(
      '/articles?utm_source=x&q=a&status=replied-many&media=video&to=2026-10-01&sort=most-requested',
    )
  })

  it("a link given junk directly drops the page's bad and default values", () => {
    const router = routerAt('/articles')
    const { href } = router.buildLocation({
      to: '/articles',
      search: { from: 'nope', sort: 'last-requested', period: '1y', page: 3 },
    } as never)
    expect(href).toBe('/articles?page=3')
  })

  it("drops rumors-site's old params", () => {
    const router = routerAt('/articles')
    const { href } = router.buildLocation({
      to: '/articles',
      search: {
        filters: 'NO_REPLY',
        articleTypes: 'TEXT',
        types: 'RUMOR',
        categoryIds: 'c1',
        start: 'now-1w/d',
        end: '2026-10-01',
        orderBy: 'replyRequestCount',
        fbclid: 'abc',
      },
    } as never)
    expect(href).toBe('/articles?fbclid=abc')
  })

  it('does not throw when untyped code hands a link no object', () => {
    const router = routerAt('/articles')
    for (const search of [undefined, null, [], 'x'])
      expect(
        router.buildLocation({ to: '/articles', search: () => search } as never)
          .href,
      ).toBe('/articles')
  })

  // On the server the router builds this same canonical location for the requested URL and
  // redirects (307) when it differs (router-core load-server.ts, loadServerRoute).
  const canonical = (url: string) => {
    const router = routerAt(url)
    return router.buildLocation({
      to: router.latestLocation.pathname,
      search: true,
      params: true,
      hash: true,
      state: true,
      _includeValidateSearch: true,
    } as never).publicHref
  }

  it('the server keeps tracking params when it redirects to the canonical URL', () => {
    expect(
      canonical(
        '/articles?utm_source=line&sort=last-requested&filters=NO_REPLY&replyType=rumor',
      ),
    ).toBe('/articles?utm_source=line&replyType=rumor')
    expect(canonical('/articles?utm_source=line&replyType=rumor')).toBe(
      '/articles?utm_source=line&replyType=rumor',
    )
  })

  it('a canonical URL is its own canonical URL, so the server never loops', () => {
    for (const url of [
      BAD,
      '/articles?__proto__=x&constructor=y&%E0%A4%A=1&replyType=rumor&replyType=bogus',
      '/articles?status=no-reply,replied-many&period=7d&from=2026-10-02&to=2026-10-01',
    ]) {
      const once = canonical(url)
      expect(canonical(once)).toBe(once)
    }
  })
})

describe('/user?id=', () => {
  const routerAt = (url: string) => {
    const root = createRootRoute()
    const page = createRoute({
      getParentRoute: () => root,
      path: '/user',
      ...userByIdSearch,
    })
    return createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: [url] }),
      parseSearch,
      stringifySearch,
    })
  }

  it('keeps the id in links', () => {
    const router = routerAt('/user')
    expect(
      router.buildLocation({
        to: '/user',
        search: { id: 'AVqVwjqQyrN2gR5nlkH5', tab: 'comments' },
      } as never).href,
    ).toBe('/user?id=AVqVwjqQyrN2gR5nlkH5&tab=comments')
  })

  it('drops an id that is not id-shaped', () => {
    const router = routerAt('/user?id=%3Cscript%3E&tab=comments')
    const search = router.matchRoutes(router.state.location).at(-1)!
      .search as Record<string, unknown>
    expect(search.id).toBeUndefined()
    expect(
      router.buildLocation({
        to: '/user',
        search: (prev: Record<string, unknown>) => prev,
      } as never).href,
    ).toBe('/user?tab=comments')
  })
})

describe('link types', () => {
  type LinkSearch = z.input<typeof articleListSearchSchema>

  it('a link may set any accepted value and leave out the rest', () => {
    const ok: LinkSearch = { status: ['asked-many'], period: '7d' }
    const none: LinkSearch = {}
    const typo: LinkSearch = {
      // @ts-expect-error a misspelled value does not compile
      sort: 'most-reqeusted',
    }
    expect([ok, none, typo]).toHaveLength(3)
  })

  it("a link may not set a 篩選條件 the page doesn't offer", () => {
    const replies: z.input<typeof replyListSearchSchema> = {
      // @ts-expect-error /replies has no 我送出的
      status: ['reported-by-me'],
    }
    expect(replies).toBeDefined()
  })
})

describe('route options', () => {
  // A type check as much as a test: `pnpm exec tsc` fails here if a page's options no longer fit
  // a route, which the tests above cannot see (they call the middleware on its own).
  it('each page spreads its options into a route', () => {
    const root = createRootRoute()
    const routes = [
      createRoute({
        getParentRoute: () => root,
        path: '/articles',
        ...articleListSearch,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/replies',
        ...replyListSearch,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/hoax-for-you',
        ...hoaxForYouSearch,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/search',
        ...searchPageSearch,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/user/$slug',
        ...userPageSearch,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/user',
        ...userByIdSearch,
      }),
    ]
    expect(routes).toHaveLength(6)
  })
})
