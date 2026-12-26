import { isRedirect } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'

import { Route } from '../session.$'

/** Where the route sends a URL, given what the router parses out of it */
function redirectOf(href: string) {
  const { pathname, search } = new URL(href, 'http://localhost')
  const beforeLoad = Route.options.beforeLoad as unknown as (ctx: {
    params: { _splat: string }
    location: { href: string; searchStr: string }
  }) => void
  try {
    beforeLoad({
      params: { _splat: pathname.replace(/^\/session\/?/i, '') },
      location: { href, searchStr: search },
    })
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
    ['/Session/AbC', '/ai/session/AbC'],
    ['/session/a%20b', '/ai/session/a%20b'],
  ])('%s goes to the session at its new URL', (from, to) => {
    expect(redirectOf(from)).toEqual({ status: 301, href: to })
  })

  it.each([
    ['/session', '/ai'],
    ['/session/', '/ai'],
    ['/session?a=1', '/ai?a=1'],
    ['/Session', '/ai'],
  ])('%s has no session, so it goes to the AI landing', (from, to) => {
    expect(redirectOf(from)).toEqual({ status: 301, href: to })
  })
})
