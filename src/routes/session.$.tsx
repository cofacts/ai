import { createFileRoute, redirect } from '@tanstack/react-router'

/** Old session links: `/session/*` moved to `/ai/session/*`. */
export const Route = createFileRoute('/session/$')({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: location.href.replace(/^\/session\//, '/ai/session/'),
      statusCode: 301,
    })
  },
})
