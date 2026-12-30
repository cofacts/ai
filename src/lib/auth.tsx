// Client-side auth context for the BFF flow.
//
// Tokens live ONLY in an HttpOnly `cofacts_session` cookie set by the server's
// `/api/auth/callback` route. This module never sees the token, never touches
// localStorage/sessionStorage, and never calls rumors-api directly. Auth-aware
// data fetching goes through TanStack server functions (e.g.
// `getCurrentUserServerFn`) which read the cookie and call rumors-api
// server-side; user hydration is seeded by the SSR root loader; the OAuth
// flow is initiated via the `login` server function (which hides the upstream
// rumors-api origin).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { AUTH_EXPIRED_EVENT } from './authExpired'
import { chatCacheKey } from './chatCache'
import type { QueryClient } from '@tanstack/react-query'
import type { CofactsUser } from '@/server/me.functions'
import { logout as logoutServerFn } from '@/server/auth.functions'
import { getCurrentUserServerFn } from '@/server/me.functions'
import { MY_ARTICLE_REPLIES_QUERY } from '@/server/replies.functions'
import { LoginModal } from '@/components/LoginModal'

export type { CofactsUser }

const ME_QUERY_KEY = ['me'] as const

// Drop user-scoped caches so the previous user's session list and chat
// messages cannot be read by an anonymous viewer in the same tab. Both
// queries use staleTime/gcTime: Infinity, so removeQueries (not invalidate)
// is required for immediate eviction.
export function clearUserScopedCache(queryClient: QueryClient) {
  queryClient.setQueryData(ME_QUERY_KEY, null)
  queryClient.removeQueries({ queryKey: ['sessions'] })
  queryClient.removeQueries({ queryKey: chatCacheKey() })
  queryClient.removeQueries({ queryKey: ['feedback'] })
  queryClient.removeQueries({ queryKey: [MY_ARTICLE_REPLIES_QUERY] })
  // The message lists' keys hold only the search, but 我查核過的, 我沒查過的 and 我送出的 are
  // resolved from the session on the server, and /search finds by meaning only for a logged-in
  // visitor. Reset (not remove) them: a list on screen drops the previous user's data at once
  // and loads again as the anonymous viewer.
  // /reply/:id holds a reply on BLOCKED messages only for a logged-in visitor.
  for (const queryKey of [
    ['ListArticles'],
    ['CountArticles'],
    ['ListReplies'],
    ['CountReplies'],
    ['SearchMessages'],
    ['SearchReplies'],
    ['CountSearch'],
    ['GetReply'],
    // A user page: each reply carries the previous user's own vote.
    ['ListUserReplies'],
  ])
    void queryClient.resetQueries({ queryKey })
  // /article/:id hides the previous user's own data itself, so it stays on screen. It loads again
  // to seed the votes that the reset below drops: its own are as old as its last load.
  void queryClient.invalidateQueries({ queryKey: ['GetArticle'] })
  // Each reply's votes hold the previous user's own vote. Reset them, so each reply shows the
  // votes in its list until the lists, loading as the anonymous viewer, seed them again.
  void queryClient.resetQueries({ queryKey: ['ArticleReplyVote'] })
}

interface AuthState {
  user: CofactsUser | null
  isLoading: boolean
  login: (redirectTo?: string) => void
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({
  children,
  serverLoadedUser,
}: {
  children: React.ReactNode
  serverLoadedUser?: CofactsUser | null
}) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const callLogout = useServerFn(logoutServerFn)
  const [pendingRedirect, setPendingRedirect] = useState<string | null>(null)

  const { data: user, isFetching } = useQuery<CofactsUser | null>({
    queryKey: ME_QUERY_KEY,
    queryFn: () => getCurrentUserServerFn(),
    initialData: serverLoadedUser ?? null,
    staleTime: Infinity,
  })

  // Owns the AUTH_EXPIRED_EVENT reaction: clear user-scoped caches and
  // open LoginModal anchored to the current pathname so re-auth lands the
  // user back where they were.
  useEffect(() => {
    const onAuthExpired = () => {
      clearUserScopedCache(queryClient)
      setPendingRedirect(router.state.location.pathname)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired)
  }, [router, queryClient])

  const login = useCallback((redirectTo?: string) => {
    setPendingRedirect(redirectTo ?? '')
  }, [])

  const logout = useCallback(async () => {
    try {
      await callLogout()
    } catch {
      // best-effort: clear local state even if the network call fails
    }
    clearUserScopedCache(queryClient)
  }, [callLogout, queryClient])

  const value = useMemo<AuthState>(
    () => ({ user: user ?? null, isLoading: isFetching, login, logout }),
    [user, isFetching, login, logout],
  )

  const isLoginModalOpen = pendingRedirect !== null

  return (
    <AuthContext.Provider value={value}>
      {children}
      <LoginModal
        open={isLoginModalOpen}
        onOpenChange={(open) => {
          if (!open) setPendingRedirect(null)
        }}
        redirectPath={pendingRedirect || undefined}
      />
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}
