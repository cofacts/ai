import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * Old session links: `/session/*` moved to `/ai/session/*`. `/session` itself also matches this
 * route, and goes to the AI landing.
 */
export const Route = createFileRoute('/session/$')({
  beforeLoad: ({ params, location }) => {
    // Replace the first segment whatever its spelling: the router also matches
    // '/Session'. `_splat` is decoded, so keep the ID as it is in the URL.
    const href = params._splat
      ? location.href.replace(/^\/[^/]+/, '/ai/session')
      : `/ai${location.searchStr}`
    throw redirect({
      href,
      statusCode: 301,
    })
  },
})
