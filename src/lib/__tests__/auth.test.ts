import { describe, expect, test } from 'vitest'
import { QueryClient } from '@tanstack/react-query'

import { clearUserScopedCache } from '../auth'
import { chatCacheKey } from '../chatCache'

describe('clearUserScopedCache', () => {
  test('removes me / sessions / chat / feedback caches so an anonymous viewer cannot read prior user data', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity } },
    })
    queryClient.setQueryData(['me'], {
      id: 'user-1',
      name: 'Alice',
      avatarUrl: null,
      avatarType: null,
      avatarData: null,
    })
    queryClient.setQueryData(
      ['sessions'],
      [{ id: 's1', name: 'old', lastUpdateTime: 0 }],
    )
    queryClient.setQueryData(chatCacheKey('s1'), { messages: ['secret-1'] })
    queryClient.setQueryData(chatCacheKey('s2'), { messages: ['secret-2'] })
    queryClient.setQueryData(['feedback', 'trace-1', 'user-1'], {
      value: 1,
      comment: 'nice',
    })
    queryClient.setQueryData(['GetSelfAvatarOptions', 'user-1'], {
      previews: { Gravatar: 'https://example.test/private-avatar' },
    })

    clearUserScopedCache(queryClient)

    expect(queryClient.getQueryData(['me'])).toBeNull()
    expect(queryClient.getQueryData(['sessions'])).toBeUndefined()
    expect(queryClient.getQueryData(chatCacheKey('s1'))).toBeUndefined()
    expect(queryClient.getQueryData(chatCacheKey('s2'))).toBeUndefined()
    expect(
      queryClient.getQueryData(['GetSelfAvatarOptions', 'user-1']),
    ).toBeUndefined()
    expect(
      queryClient.getQueryData(['feedback', 'trace-1', 'user-1']),
    ).toBeUndefined()
  })

  test('resets the message lists and /search, whose results depend on the session', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity } },
    })
    const search = { status: ['reported-by-me'] }
    queryClient.setQueryData(['ListArticles', search], {
      pages: [{ items: ['mine'] }],
      pageParams: [undefined],
    })
    queryClient.setQueryData(['CountArticles', search], 3)
    queryClient.setQueryData(['ListReplies', search], {
      pages: [{ items: ['mine'] }],
      pageParams: [undefined],
    })
    queryClient.setQueryData(['CountReplies', search], 3)
    queryClient.setQueryData(['SearchMessages', search], {
      pages: [{ items: ['mine'] }],
      pageParams: [undefined],
    })
    queryClient.setQueryData(['SearchReplies', search], {
      pages: [{ items: ['mine'] }],
      pageParams: [undefined],
    })
    queryClient.setQueryData(['CountSearch', search], 3)

    clearUserScopedCache(queryClient)

    for (const key of [
      'ListArticles',
      'CountArticles',
      'ListReplies',
      'CountReplies',
      'SearchMessages',
      'SearchReplies',
      'CountSearch',
    ])
      expect(queryClient.getQueryData([key, search])).toBeUndefined()
  })

  test('loads /article/:id again without taking it off the screen', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity } },
    })
    queryClient.setQueryData(['GetArticle', 'a1'], { text: 'public' })

    clearUserScopedCache(queryClient)

    expect(queryClient.getQueryData(['GetArticle', 'a1'])).toBeDefined()
    expect(queryClient.getQueryState(['GetArticle', 'a1'])?.isInvalidated).toBe(
      true,
    )
  })

  test('resets /reply/:id, which holds a hidden reply for a logged-in visitor', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity } },
    })
    queryClient.setQueryData(['GetReply', 'r1'], { text: 'hidden' })

    clearUserScopedCache(queryClient)

    expect(queryClient.getQueryData(['GetReply', 'r1'])).toBeUndefined()
  })

  test("resets each reply's votes, which hold the user's own vote", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity } },
    })
    const queryKey = ['ArticleReplyVote', { articleId: 'a', replyId: 'r' }]
    queryClient.setQueryData(queryKey, {
      positiveCount: 1,
      negativeCount: 0,
      ownVote: 'UPVOTE',
    })

    clearUserScopedCache(queryClient)

    expect(queryClient.getQueryData(queryKey)).toBeUndefined()
  })

  test("resets a user page's replies, which hold the user's own votes", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity } },
    })
    const queryKey = ['ListUserReplies', 'u1', { tab: 'replies' }]
    queryClient.setQueryData(queryKey, {
      pages: [{ items: [{ replies: [{ ownVote: 'UPVOTE' }] }] }],
      pageParams: [undefined],
    })

    clearUserScopedCache(queryClient)

    expect(queryClient.getQueryData(queryKey)).toBeUndefined()
  })

  test('leaves unrelated caches untouched', () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(['something-else'], { keep: true })

    clearUserScopedCache(queryClient)

    expect(queryClient.getQueryData(['something-else'])).toEqual({ keep: true })
  })
})
