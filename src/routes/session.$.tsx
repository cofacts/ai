import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * Old session links: `/session/*` moved to `/ai/session/*`. `/session` itself also matches this
 * route, and goes to the AI landing.
 */
export const Route = createFileRoute('/session/$')({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: location.href
        .replace(/^\/session\/?(?=[?#]|$)/, '/ai')
        .replace(/^\/session\//, '/ai/session/'),
      statusCode: 301,
    })
  },
})
