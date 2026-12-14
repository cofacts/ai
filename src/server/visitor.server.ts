// The logged-in visitor's user id, read from the session cookie's JWT without a rumors-api round
// trip. Server-only: use it inside createServerFn handlers.

import { getCookie } from '@tanstack/react-start/server'

import { verifySessionToken } from './jwt'
import { SESSION_COOKIE_NAME } from './sessionCookie'

/** The visitor's user id, or `undefined` when nobody is logged in or the token is not valid. */
export async function getVisitorId(): Promise<string | undefined> {
  const token = getCookie(SESSION_COOKIE_NAME)
  if (!token) return undefined
  try {
    return (await verifySessionToken(token)).userId
  } catch {
    return undefined
  }
}
