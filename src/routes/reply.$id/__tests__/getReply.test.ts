import { afterEach, describe, expect, test, vi } from 'vitest'

import { Route, getReply } from '../index'
import { cofactsExec } from '@/server/cofacts.server'

vi.mock('@tanstack/react-start', () => import('@/test/createServerFnMock'))
vi.mock('@/server/cofacts.server', () => ({ cofactsExec: vi.fn() }))
vi.mock('@/lib/pageOrigin', () => ({
  getPageOrigin: () => 'https://example.test',
}))

const mockedExec = vi.mocked(cofactsExec)

afterEach(() => {
  vi.clearAllMocks()
})

const article = (id: string) => ({
  id,
  text: `訊息 ${id}`,
  articleType: 'TEXT',
  replyCount: 1,
  replyRequestCount: 1,
  createdAt: '2026-01-01T00:00:00Z',
  attachmentUrl: null,
})

const link = (articleId: string, status: string, createdAt: string) => ({
  articleId,
  replyId: 'r1',
  replyType: 'RUMOR',
  status,
  createdAt,
  canUpdateStatus: false,
  positiveFeedbackCount: 0,
  negativeFeedbackCount: 0,
  ownVote: null,
  user: null,
  article: article(articleId),
})

function reply(
  articleReplies: Array<
    Omit<ReturnType<typeof link>, 'user'> & { user: object | null }
  >,
) {
  return {
    id: 'r1',
    text: '雨水不會傳播病毒。',
    reference: 'https://spam.test/ref',
    createdAt: '2025-12-31T00:00:00Z',
    user: { id: 'author', name: '原作者' },
    hyperlinks: [{ url: null }, { url: 'https://example.test/source' }],
    articleReplies,
    similarReplies: {
      edges: [
        { node: { id: 'r1', text: 'itself', articleReplies: [] } },
        {
          node: {
            id: 'r2',
            text: '相似',
            articleReplies: [{ status: 'NORMAL' }, { status: 'DELETED' }],
          },
        },
        {
          node: {
            id: 'r3',
            text: '被隱藏',
            articleReplies: [{ status: 'BLOCKED' }],
          },
        },
        {
          node: {
            id: 'r4',
            text: '作者刪除',
            articleReplies: [{ status: 'DELETED' }],
          },
        },
      ],
    },
  }
}

describe('getReply', () => {
  test('lists the original and the other messages, and leaves BLOCKED links and the reply itself out', async () => {
    mockedExec.mockResolvedValue({
      GetReply: reply([
        link('a2', 'NORMAL', '2026-02-01T00:00:00Z'),
        link('a1', 'NORMAL', '2026-01-01T00:00:00Z'),
        link('a3', 'BLOCKED', '2026-03-01T00:00:00Z'),
      ]),
      GetUser: null,
    })
    const data = await getReply({ data: 'r1' })

    expect(data?.hidden).toBe(false)
    expect(data?.text).toBe('雨水不會傳播病毒。')
    expect(data?.original?.articleId).toBe('a1')
    expect(data?.others.map((usage) => usage.articleId)).toEqual(['a2'])
    expect(data?.citationCount).toBe(2)
    expect(data?.hyperlinks).toEqual([{ url: 'https://example.test/source' }])
    expect(data?.similarReplies).toEqual([
      {
        id: 'r2',
        text: '相似',
        citationCount: 1,
        citationCountCapped: false,
      },
      {
        id: 'r4',
        text: '作者刪除',
        citationCount: 0,
        citationCountCapped: false,
      },
    ])
  })

  test('lists similar replies on BLOCKED messages only to a logged-in visitor', async () => {
    mockedExec.mockResolvedValue({
      GetReply: reply([link('a1', 'NORMAL', '2026-01-01T00:00:00Z')]),
      GetUser: { id: 'u1' },
    })
    const data = await getReply({ data: 'r1' })
    expect(data?.similarReplies.map(({ id }) => id)).toEqual(['r2', 'r3', 'r4'])
  })

  test('takes the author from the reply, not from whoever added it to the first message listed', async () => {
    mockedExec.mockResolvedValue({
      GetReply: reply([
        {
          ...link('a2', 'NORMAL', '2026-02-01T00:00:00Z'),
          user: { id: 'editor', name: '後來的編輯' },
        },
      ]),
      GetUser: null,
    })
    const data = await getReply({ data: 'r1' })
    expect(data?.author).toMatchObject({ id: 'author', name: '原作者' })
    expect(data?.createdAt).toBe('2025-12-31T00:00:00Z')
  })

  test('keeps a reply on BLOCKED messages only out of a logged-out page', async () => {
    const onlyBlocked = reply([link('a1', 'BLOCKED', '2026-01-01T00:00:00Z')])
    mockedExec.mockResolvedValue({ GetReply: onlyBlocked, GetUser: null })
    const loggedOut = await getReply({ data: 'r1' })
    expect(loggedOut).toMatchObject({
      hidden: true,
      text: null,
      reference: null,
      hyperlinks: [],
      author: null,
      original: null,
      similarReplies: [],
    })
    // Nothing of it anywhere in what goes into the page's HTML.
    expect(JSON.stringify(loggedOut)).not.toMatch(
      /雨水|spam\.test|example\.test|原作者|相似/,
    )

    mockedExec.mockResolvedValue({
      GetReply: onlyBlocked,
      GetUser: { id: 'u1' },
    })
    expect(await getReply({ data: 'r1' })).toMatchObject({
      hidden: true,
      text: '雨水不會傳播病毒。',
    })
  })

  test('rejects an empty id', async () => {
    await expect(getReply({ data: '' })).rejects.toThrow('id must be text')
  })
})

describe('the loader', () => {
  const load = (hidden: boolean, locale: string) =>
    (
      Route.options.loader as unknown as (
        ctx: object,
      ) => Promise<{ text: string | null; siteName: string }>
    )({
      params: { id: 'r1' },
      context: {
        locale,
        queryClient: {
          ensureQueryData: () => Promise.resolve({ text: '內文', hidden }),
        },
      },
    })

  test("leaves a hidden reply's text out, as the router keeps it after logout", async () => {
    expect((await load(true, 'zh-TW')).text).toBeNull()
    expect((await load(false, 'zh-TW')).text).toBe('內文')
  })

  test("names the site in the visitor's language", async () => {
    expect((await load(false, 'zh-TW')).siteName).toBe('Cofacts 真的假的')
    expect((await load(false, 'en')).siteName).toBe('Cofacts')
    expect((await load(false, 'ja')).siteName).toBe('Cofacts')
  })
})

test('an unknown reply is a 404', async () => {
  const loader = Route.options.loader as unknown as (
    ctx: object,
  ) => Promise<unknown>
  await expect(
    loader({
      params: { id: 'missing' },
      context: {
        queryClient: { ensureQueryData: () => Promise.resolve(null) },
      },
    }),
  ).rejects.toMatchObject({ isNotFound: true })
})
