import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHost } from '@tanstack/react-start/server'

import { localeFromHost } from './locale'

/**
 * The locale for this page view, from the host. The server reads the request's Host header,
 * which the Cloudflare Tunnel passes through unchanged; the browser reads its own location, so
 * client navigation needs no request to the server. X-Forwarded-Host is ignored, so a client
 * can't pick the SSR language by sending it.
 */
export const getLocale = createIsomorphicFn()
  .server(() => localeFromHost(getRequestHost()))
  .client(() => localeFromHost(window.location.hostname))
