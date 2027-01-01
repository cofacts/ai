// The Cofacts website that goes with the API this deployment uses: for the RSS feed, which
// this app does not serve, and for the article URL handed to the AI writer. Links to a page of
// this app don't need it; they use the path (`/article/:id`).
//
// Staging points COFACTS_API_URL at dev-api.cofacts.tw, so an article created there exists on
// dev.cofacts.tw and not on cofacts.tw.
//
// The site URL is derived from the API URL rather than hardcoded, so the two can
// never drift apart:
//
//   https://dev-api.cofacts.tw  ->  https://dev.cofacts.tw
//   https://api.cofacts.tw      ->  https://cofacts.tw
//
// The derivation is a convention, not a guarantee, so COFACTS_SITE_URL overrides
// it outright for any deployment that does not follow the pattern.
//
// Server-only: depends on getApiBase(), which reads process.env.

import { getApiBase } from './api-base'

/**
 * Strips the API subdomain from a hostname.
 *
 * `api.` is dropped entirely; a prefixed form like `dev-api.` keeps its prefix
 * (`dev.`). A hostname matching neither is returned unchanged, which is the
 * right answer for a deployment that does not follow the convention — and the
 * reason COFACTS_SITE_URL exists.
 */
function apiHostToSiteHost(host: string): string {
  const withPrefix = /^([^.]+)-api\.(.+)$/.exec(host)
  if (withPrefix) return `${withPrefix[1]}.${withPrefix[2]}`
  if (host.startsWith('api.')) return host.slice('api.'.length)
  return host
}

/** Base URL of the Cofacts website, with no trailing slash. */
export function getSiteBase(): string {
  const override = process.env.COFACTS_SITE_URL
  if (override) return override.replace(/\/+$/, '')

  const api = new URL(getApiBase())
  api.hostname = apiHostToSiteHost(api.hostname)
  return api.origin
}

/** Full URL of one Cofacts article, to hand to the writer. */
export function getArticleUrl(articleId: string): string {
  return `${getSiteBase()}/article/${articleId}`
}
