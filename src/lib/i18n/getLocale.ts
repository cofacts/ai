import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHost } from '@tanstack/react-start/server'

import { localeFromHost } from './locale'

/**
 * The locale for this page view, from the host. The server reads the request (X-Forwarded-Host
 * first, for Cloudflare); the browser reads its own location, so client navigation needs no
 * request to the server.
 */
export const getLocale = createIsomorphicFn()
  .server(() => localeFromHost(getRequestHost({ xForwardedHost: true })))
  .client(() => localeFromHost(window.location.hostname))
