import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isNotFound, isRedirect } from '@tanstack/react-router'

import { userCommentsFilter, userRepliesVariables } from '../-lib'
import { userPageDefaults, userPageSearchSchema } from '@/lib/search-params'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))

const { cofactsExec } = await import('@/server/cofacts.server')
const {
  getBadge,
  getSelfAvatarOptions,
  selfAvatarOptionsQuery,
  getUser,
  listUserComments,
  listUserReplies,
  updateUserAvatar,
  updateUserProfile,
  REPLIES_PAGE_SIZE,
  COMMENTS_PAGE_SIZE,
} = await import('../-user.functions')
const { Route: BySlug } = await import('../user.$slug')
const { Route: ById } = await import('../user.index')

const exec = vi.mocked(cofactsExec)

it('keeps avatar options for different users in separate cache entries', () => {
  expect(selfAvatarOptionsQuery('u1').queryKey).not.toEqual(
    selfAvatarOptionsQuery('u2').queryKey,
  )
})

beforeEach(() => {
  exec.mockReset()
})

describe('userRepliesVariables', () => {
  it('lists the messages the user replied to, newest reply of theirs first', () => {
    expect(userRepliesVariables(userPageDefaults, 'u1')).toEqual({
      filter: { articleReply: { userId: 'u1' } },
      orderBy: [{ lastMatchingArticleReplyCreatedAt: 'DESC' }],
    })
  })

  it('puts 被認為 and 時間 on the user’s own reply, and the rest on the message', () => {
    const search = userPageSearchSchema.parse({
      replyType: 'rumor,not-article',
      media: 'image',
      topic: 't1',
      from: '2026-12-01',
      to: '2026-12-07',
      sort: 'most-requested',
    })
    expect(userRepliesVariables(search, 'u1')).toEqual({
      filter: {
        articleReply: {
          userId: 'u1',
          replyTypes: ['RUMOR', 'NOT_ARTICLE'],
          createdAt: {
            GTE: '2026-12-01T00:00:00.000+08:00',
            LTE: '2026-12-07T23:59:59.999+08:00',
          },
        },
        articleTypes: ['IMAGE'],
        categoryIds: ['t1'],
      },
      orderBy: [{ replyRequestCount: 'DESC' }],
    })
  })
})

describe('userCommentsFilter', () => {
  it('takes only the user and 時間', () => {
    expect(userCommentsFilter(userPageDefaults, 'u1')).toEqual({
      userId: 'u1',
    })
    const search = userPageSearchSchema.parse({
      tab: 'comments',
      from: '2026-12-01',
      replyType: 'rumor',
    })
    expect(userCommentsFilter(search, 'u1')).toEqual({
      userId: 'u1',
      createdAt: { GTE: '2026-12-01T00:00:00.000+08:00' },
    })
  })
})

describe('getUser', () => {
  it('rejects a key that is not text', async () => {
    await expect(getUser({ data: { id: 3 } as never })).rejects.toThrow()
    await expect(getUser({ data: { slug: '' } })).rejects.toThrow()
    await expect(getUser({ data: { slug: 'x'.repeat(300) } })).rejects.toThrow()
    expect(exec).not.toHaveBeenCalled()
  })

  it('reads an empty slug as none', async () => {
    exec.mockResolvedValue({
      GetUser: {
        id: 'u1',
        slug: '',
        name: 'Alice',
        bio: null,
        appId: null,
        avatarUrl: null,
        avatarType: null,
        avatarData: null,
        level: 3,
      },
    })
    await expect(getUser({ data: { id: 'u1' } })).resolves.toMatchObject({
      id: 'u1',
      slug: null,
      isChatbotUser: false,
      majorBadgeId: null,
      majorBadgeName: null,
      majorBadgeImageUrl: null,
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), { id: 'u1' })
  })

  it('maps major badge fields when present', async () => {
    exec.mockResolvedValue({
      GetUser: {
        id: 'u1',
        slug: 'alice',
        name: 'Alice',
        bio: null,
        appId: null,
        avatarUrl: null,
        avatarType: null,
        avatarData: null,
        level: 3,
        majorBadgeId: 'b1',
        majorBadgeName: '認證查核者',
        majorBadgeImageUrl: 'https://example.com/badge.png',
      },
    })
    await expect(getUser({ data: { id: 'u1' } })).resolves.toMatchObject({
      majorBadgeId: 'b1',
      majorBadgeName: '認證查核者',
      majorBadgeImageUrl: 'https://example.com/badge.png',
    })
  })

  it('tells a user of the LINE bot', async () => {
    exec.mockResolvedValue({
      GetUser: { id: 'u1', slug: null, appId: 'RUMORS_LINE_BOT', level: 0 },
    })
    await expect(getUser({ data: { id: 'u1' } })).resolves.toMatchObject({
      isChatbotUser: true,
    })
  })
})

describe('getBadge', () => {
  it('rejects an id that is not valid text', async () => {
    await expect(getBadge({ data: { id: 3 } as never })).rejects.toThrow()
    await expect(getBadge({ data: { id: '' } })).rejects.toThrow()
    await expect(getBadge({ data: { id: 'x'.repeat(300) } })).rejects.toThrow()
    expect(exec).not.toHaveBeenCalled()
  })

  it('returns mapped badge fields', async () => {
    exec.mockResolvedValue({
      GetBadge: {
        id: 'b1',
        name: '認證查核者',
        description: '說明內容',
        icon: 'https://example.com/badge.png',
      },
    })
    await expect(getBadge({ data: { id: 'b1' } })).resolves.toEqual({
      id: 'b1',
      name: '認證查核者',
      description: '說明內容',
      icon: 'https://example.com/badge.png',
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), { id: 'b1' })
  })

  it('returns null when the badge does not exist', async () => {
    exec.mockResolvedValue({ GetBadge: null })
    await expect(getBadge({ data: { id: 'missing' } })).resolves.toBeNull()
  })
})

describe('updateUserProfile', () => {
  it('rejects empty name or overly long fields without calling API', async () => {
    await expect(
      updateUserProfile({ data: { name: '   ', slug: 'a', bio: '' } }),
    ).rejects.toThrow()
    await expect(
      updateUserProfile({
        data: { name: 'Alice', slug: 'x'.repeat(300), bio: '' },
      }),
    ).rejects.toThrow()
    await expect(
      updateUserProfile({
        data: { name: 'Alice', slug: 'alice', bio: 'b'.repeat(2001) },
      }),
    ).rejects.toThrow()
    // rumors-api would ignore an empty bio and report success.
    await expect(
      updateUserProfile({ data: { name: 'Alice', slug: 'alice', bio: '' } }),
    ).rejects.toThrow()
    await expect(
      updateUserProfile({ data: { name: 'Alice', slug: 'alice', bio: '  ' } }),
    ).rejects.toThrow()
    expect(exec).not.toHaveBeenCalled()
  })

  it('trims name and returns normalized user', async () => {
    exec.mockResolvedValue({
      UpdateUser: {
        id: 'u1',
        slug: 'alice-tw',
        name: 'Alice',
        bio: 'hello',
        appId: null,
        avatarUrl: null,
        avatarType: 'OpenPeeps',
        avatarData: null,
        level: 2,
        majorBadgeId: null,
        majorBadgeName: null,
        majorBadgeImageUrl: null,
      },
    })
    await expect(
      updateUserProfile({
        data: { name: '  Alice  ', slug: 'alice-tw', bio: 'hello' },
      }),
    ).resolves.toMatchObject({
      id: 'u1',
      slug: 'alice-tw',
      name: 'Alice',
      bio: 'hello',
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      name: 'Alice',
      slug: 'alice-tw',
      bio: 'hello',
    })
  })
})

describe('getSelfAvatarOptions', () => {
  it('preserves a missing avatar type instead of replacing the current avatar', async () => {
    exec.mockResolvedValue({
      GetUser: {
        id: 'u1',
        email: null,
        facebookId: null,
        githubId: null,
        availableAvatarTypes: ['OpenPeeps'],
        avatarType: null,
        avatarData: null,
      },
    })
    expect(await getSelfAvatarOptions()).toMatchObject({ avatarType: null })
  })

  it('computes preview URLs server-side without exposing email or provider ids', async () => {
    exec.mockResolvedValue({
      GetUser: {
        id: 'u1',
        email: 'Alice@Example.com ',
        facebookId: 'fb123',
        githubId: 'gh456',
        availableAvatarTypes: ['OpenPeeps', 'Gravatar', 'Facebook', 'Github'],
        avatarType: 'OpenPeeps',
        avatarData: null,
      },
    })
    const result = await getSelfAvatarOptions()
    expect(result).not.toBeNull()
    expect(result).not.toHaveProperty('email')
    expect(result).not.toHaveProperty('facebookId')
    expect(result).not.toHaveProperty('githubId')
    expect(result?.previews.Gravatar).toBe(
      'https://www.gravatar.com/avatar/c160f8cc69a4f0bf2b0362752353d060?s=100&d=identicon&r=g',
    )
    expect(result?.previews.Facebook).toBe(
      'https://graph.facebook.com/v9.0/fb123/picture?height=100',
    )
    expect(result?.previews.Github).toBe(
      'https://avatars2.githubusercontent.com/u/gh456?s=100',
    )
  })
})

describe('updateUserAvatar', () => {
  it('rejects invalid avatarType or missing OpenPeeps avatarData', async () => {
    await expect(
      updateUserAvatar({
        data: { avatarType: 'Invalid' as never, avatarData: null },
      }),
    ).rejects.toThrow()
    await expect(
      updateUserAvatar({
        data: { avatarType: 'OpenPeeps', avatarData: '{bad-json' },
      }),
    ).rejects.toThrow()
    expect(exec).not.toHaveBeenCalled()
  })

  it('drops avatarData for non-OpenPeeps avatars', async () => {
    exec.mockResolvedValue({
      UpdateUser: {
        id: 'u1',
        avatarUrl: 'https://avatars2.githubusercontent.com/u/1?s=100',
        avatarType: 'Github',
        avatarData: null,
      },
    })
    await expect(
      updateUserAvatar({
        data: { avatarType: 'Github', avatarData: '{"flip":true}' },
      }),
    ).resolves.toMatchObject({ avatarType: 'Github', avatarData: null })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      avatarType: 'Github',
      avatarData: null,
    })
  })
})

const reply = (id: string, userId: string) => ({
  createdAt: '2026-12-02T00:00:00Z',
  userId,
  positiveFeedbackCount: 1,
  negativeFeedbackCount: 0,
  ownVote: null,
  user: {
    id: userId,
    name: userId,
    avatarUrl: null,
    avatarType: null,
    avatarData: null,
    level: 1,
  },
  reply: {
    id,
    type: 'RUMOR',
    text: `reply ${id}`,
    articleReplies: [{ status: 'NORMAL' }],
  },
})

describe('listUserReplies', () => {
  it('asks for only the user’s own replies under each message', async () => {
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 1,
        edges: [
          {
            cursor: 'c1',
            node: {
              id: 'a1',
              text: 'text',
              articleType: 'TEXT',
              createdAt: '2026-12-01T00:00:00Z',
              replyRequestCount: 2,
              attachmentUrl: null,
              articleReplies: [reply('r2', 'u1')],
            },
          },
        ],
      },
    })
    const page = await listUserReplies({
      data: { userId: 'u1', search: { sort: 'bogus' } },
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      userId: 'u1',
      ...userRepliesVariables(userPageDefaults, 'u1'),
      after: undefined,
      first: REPLIES_PAGE_SIZE,
    })
    expect(page.items[0]?.replies.map((r) => r.id)).toEqual(['r2'])
    // A short page is the last one.
    expect(page.nextCursor).toBeUndefined()
  })

  it('passes on the thumbnail of a video, or null before it has one', async () => {
    const video = (id: string, attachmentUrl: string | null) => ({
      cursor: `c-${id}`,
      node: {
        id,
        text: 'text',
        articleType: 'VIDEO',
        createdAt: '2026-12-01T00:00:00Z',
        replyRequestCount: 2,
        attachmentUrl,
        articleReplies: [reply(`r-${id}`, 'u1')],
      },
    })
    exec.mockResolvedValue({
      ListArticles: {
        totalCount: 2,
        edges: [video('a', 'https://example.com/a.jpg'), video('b', null)],
      },
    })
    const page = await listUserReplies({ data: { userId: 'u1', search: {} } })
    expect(page.items.map((i) => i.thumbnailUrl)).toEqual([
      'https://example.com/a.jpg',
      null,
    ])
  })

  it('needs a user id', async () => {
    await expect(listUserReplies({ data: { search: {} } })).rejects.toThrow()
  })
})

describe('listUserComments', () => {
  it('trims the reason and dates the comment by its last edit', async () => {
    exec.mockResolvedValue({
      ListReplyRequests: {
        totalCount: 1,
        edges: [
          {
            cursor: 'c1',
            node: {
              id: 'rr1',
              reason: '  why  ',
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-03T00:00:00Z',
              positiveFeedbackCount: null,
              negativeFeedbackCount: 2,
              article: {
                id: 'a1',
                text: 'text',
                articleType: 'IMAGE',
                createdAt: '2026-11-30T00:00:00Z',
                replyRequestCount: 4,
                replyCount: 3,
                attachmentUrl: 'https://example.com/a1.jpg',
              },
            },
          },
        ],
      },
    })
    const page = await listUserComments({
      data: { userId: 'u1', search: { tab: 'comments' } },
    })
    expect(exec).toHaveBeenCalledWith(expect.anything(), {
      filter: { userId: 'u1' },
      after: undefined,
      first: COMMENTS_PAGE_SIZE,
    })
    expect(page.items).toEqual([
      {
        id: 'rr1',
        reason: 'why',
        date: '2026-12-03T00:00:00Z',
        positiveCount: 0,
        negativeCount: 2,
        article: {
          id: 'a1',
          text: 'text',
          articleType: 'IMAGE',
          createdAt: '2026-11-30T00:00:00Z',
          replyRequestCount: 4,
          replyCount: 3,
          thumbnailUrl: 'https://example.com/a1.jpg',
        },
      },
    ])
  })
})

describe('listUserComments thumbnails', () => {
  it('passes on the thumbnail of a video, or null before it has one', async () => {
    const comment = (id: string, attachmentUrl: string | null) => ({
      cursor: `c-${id}`,
      node: {
        id: `rr-${id}`,
        reason: 'why',
        createdAt: '2026-12-01T00:00:00Z',
        article: { id, articleType: 'VIDEO', replyCount: 0, attachmentUrl },
      },
    })
    exec.mockResolvedValue({
      ListReplyRequests: {
        totalCount: 2,
        edges: [comment('a', 'https://example.com/a.jpg'), comment('b', null)],
      },
    })
    const page = await listUserComments({
      data: { userId: 'u1', search: { tab: 'comments' } },
    })
    expect(page.items.map((i) => i.article.thumbnailUrl)).toEqual([
      'https://example.com/a.jpg',
      null,
    ])
  })
})

// The loaders, with a query client that answers GetUserPage with `user` and lists nothing.
type Loader = (ctx: object) => Promise<unknown>
const context = (user: object | null) => ({
  queryClient: {
    ensureQueryData: vi.fn(() => Promise.resolve(user)),
    ensureInfiniteQueryData: vi.fn(() => Promise.resolve()),
    prefetchQuery: vi.fn(() => Promise.resolve()),
  },
})
const userWith = (slug: string | null) => ({ id: 'u1', slug, name: 'Alice' })

/** What the loader threw, for a test to look at. */
async function thrown(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return error as { options: Record<string, unknown> }
  }
  throw new Error('the loader did not throw')
}

describe('/user/:slug loader', () => {
  const load = BySlug.options.loader as unknown as Loader
  const run = (user: object | null, slug: string, search = {}) =>
    load({
      context: context(user),
      params: { slug },
      deps: userPageSearchSchema.parse(search),
      location: { search },
    })

  it('is not found when no user has the slug', async () => {
    expect(isNotFound(await thrown(run(null, 'nobody')))).toBe(true)
  })

  it('is not found, without asking, when the slug is too long to be one', async () => {
    const ctx = context(userWith('alice'))
    const error = await thrown(
      load({
        context: ctx,
        params: { slug: 'x'.repeat(300) },
        deps: userPageSearchSchema.parse({}),
        location: { search: {} },
      }),
    )
    expect(isNotFound(error)).toBe(true)
    expect(ctx.queryClient.ensureQueryData).not.toHaveBeenCalled()
  })

  it('sends a slug read as another to the user’s own with 303, keeping every param', async () => {
    const error = await thrown(
      run(userWith('Alice'), 'alice', { tab: 'comments', utm_source: 'x' }),
    )
    expect(isRedirect(error)).toBe(true)
    expect(error.options).toMatchObject({
      to: '/user/$slug',
      params: { slug: 'Alice' },
      search: { tab: 'comments', utm_source: 'x' },
      statusCode: 303,
    })
  })

  it('sends a user without a slug to /user?id= with 303', async () => {
    const error = await thrown(run(userWith(null), 'old'))
    expect(error.options).toMatchObject({
      to: '/user',
      search: { id: 'u1' },
      statusCode: 303,
    })
  })

  it('loads the tab of the URL and gives head() the name', async () => {
    const ctx = context(userWith('alice'))
    const search = userPageSearchSchema.parse({ tab: 'comments' })
    await expect(
      load({
        context: ctx,
        params: { slug: 'alice' },
        deps: search,
        location: {},
      }),
    ).resolves.toEqual({ name: 'Alice' })
    expect(ctx.queryClient.ensureInfiniteQueryData).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['ListUserComments', 'u1', search],
      }),
    )
    // 主題 is only on the replies tab.
    expect(ctx.queryClient.prefetchQuery).not.toHaveBeenCalled()
  })
})

describe('/user?id= loader', () => {
  const load = ById.options.loader as unknown as Loader
  const run = (user: object | null, search: Record<string, unknown>) =>
    load({
      context: context(user),
      deps: { ...userPageSearchSchema.parse(search), id: search.id },
      location: { search },
    })

  it('is not found without an id or without a user', async () => {
    expect(isNotFound(await thrown(run(userWith(null), {})))).toBe(true)
    expect(isNotFound(await thrown(run(null, { id: 'u9' })))).toBe(true)
  })

  it('sends a user with a slug to /user/:slug with 303, keeping the other params', async () => {
    const error = await thrown(
      run(userWith('alice'), { id: 'u1', tab: 'comments', utm_source: 'x' }),
    )
    expect(error.options).toMatchObject({
      to: '/user/$slug',
      params: { slug: 'alice' },
      search: { tab: 'comments', utm_source: 'x' },
      statusCode: 303,
    })
    expect(error.options.search).not.toHaveProperty('id')
  })

  it('shows the page of a user without a slug', async () => {
    await expect(run(userWith(null), { id: 'u1' })).resolves.toEqual({
      name: 'Alice',
    })
  })
})

describe('the page title', () => {
  const title = async (
    locale: string,
    loaderData?: object,
    status = 'success',
  ) => {
    const head = BySlug.options.head as unknown as (
      args: object,
    ) => Promise<{ meta?: Array<{ title: string }> }>
    return (await head({ loaderData, match: { status, context: { locale } } }))
      .meta?.[0]?.title
  }

  it('is the user’s name, with the site named in the page’s language', async () => {
    expect(await title('zh-TW', { name: 'Alice' })).toBe(
      'Alice | Cofacts 真的假的',
    )
    expect(await title('en', { name: 'Alice' })).toBe('Alice | Cofacts')
    expect(await title('en', { name: null })).toBe('Anonymous user | Cofacts')
  })

  it('says there is no such user, but not when loading failed', async () => {
    expect(await title('zh-TW', undefined, 'notFound')).toBe(
      '找不到使用者 | Cofacts 真的假的',
    )
    expect(await title('en', undefined, 'notFound')).toBe(
      'User not found | Cofacts',
    )
    expect(await title('en', undefined, 'error')).toBeUndefined()
  })
})
