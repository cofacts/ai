// Feed links for 訂閱本頁 on the list pages.
//
// The feed is rumors-site's /api/articles/:feed. It reads the list's `ListArticles` variables
// from `json`, in json-url's `lzma` format: msgpack, then LZMA at level 9, then URL-safe base64
// without padding. The feed decodes it with json-url, so links made here must keep that format.
//
// Server-only: getSiteBase() reads process.env.

import { compress } from 'lzma1'
import msgpack5 from 'msgpack5'

import { getSiteBase } from './cofactsSite'

const msgpack = msgpack5()

/** `variables` in json-url's `lzma` format, for the feed's `json` param. */
export function encodeFeedVariables(variables: unknown): string {
  const packed = msgpack.encode(variables).slice()
  // json-url uses LZMA-JS at level 9, which ends the stream with a marker.
  const bytes = compress(packed, { level: 9, endMarker: true })
  // LZMA-JS writes level 9's dictionary size (32 MiB) in the header; lzma1 writes the smallest
  // that covers the input. The data is the same, so write LZMA-JS's, and links match
  // rumors-site's byte for byte.
  new DataView(bytes.buffer, bytes.byteOffset).setUint32(1, 1 << 25, true)
  return Buffer.from(bytes).toString('base64url')
}

/** The RSS feed of a list with these `ListArticles` variables, on the site matching the API. */
export function getFeedUrl(variables: unknown): string {
  return `${getSiteBase()}/api/articles/rss2?json=${encodeFeedVariables(variables)}`
}
