import { isRedirect } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'

import { Route } from '../session.$'

/** Where the route sends a URL */
function redirectOf(href: string) {
  const beforeLoad = Route.options.beforeLoad as unknown as (ctx: {
    location: { href: string }
  }) => void
  try {
    beforeLoad({ location: { href } })
  } catch (e) {
    if (isRedirect(e)) return { status: e.status, href: e.options.href }
    throw e
  }
}

describe('/session/*', () => {
  it.each([
    ['/session/abc', '/ai/session/abc'],
    ['/session/abc/tool/def', '/ai/session/abc/tool/def'],
    ['/session/abc?a=1', '/ai/session/abc?a=1'],
  ])('%s goes to the session at its new URL', (from, to) => {
    expect(redirectOf(from)).toEqual({ status: 301, href: to })
  })

  it.each([
    ['/session', '/ai'],
    ['/session/', '/ai'],
    ['/session?a=1', '/ai?a=1'],
  ])('%s has no session, so it goes to the AI landing', (from, to) => {
    expect(redirectOf(from)).toEqual({ status: 301, href: to })
  })
})
