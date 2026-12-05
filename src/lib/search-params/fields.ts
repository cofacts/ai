// Parsers for the search param fields that the page schemas are built from.
//
// The router hands a schema whatever is in the address bar, so nothing here may trust it: a
// value that is missing, misspelled, out of range or plain garbage falls back to its default
// instead of throwing. A page therefore never needs an error state for a bad URL.
//
// The router reads the query string with lib/urlSearch.ts, so values arrive as the text in the
// address bar: a string, or an array of strings when a key is repeated. A list (`replyType`) is
// written comma-joined (`rumor,not-rumor`); an array is accepted too. A field that holds one value
// takes the first when the key is repeated. Numbers and booleans are still turned back into text,
// in case something hands a schema an already-parsed object.

import { z } from 'zod'

import {
  ARTICLE_STATUSES,
  EXCLUSIVE_STATUSES,
  MAX_KEYWORD_LENGTH,
  MAX_TOPICS,
  PERIODS,
  REPLY_TYPES,
} from './values'
import type { ArticleStatus, Period } from './values'

// Topic (category) and user ids are opaque to us; this only keeps out anything that is not
// id-shaped. rumors-api ids are Elasticsearch ids, which are URL-safe base64.
const TOPIC_ID = /^[A-Za-z0-9_-]{1,64}$/
const USER_ID = /^[A-Za-z0-9_-]{1,128}$/

// Invisible characters that only hide or reorder text: zero-width space, direction marks and
// overrides, word joiners, BOM, soft hyphen. ZWJ and ZWNJ stay, since emoji and some scripts need them.
const INVISIBLE =
  /[\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g

// The text a number or boolean would have had in the URL.
const scalarToString = (raw: unknown) =>
  typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : raw

// One value: the first of a repeated key (`?q=a&q=b`), as text.
const oneValue = (raw: unknown) =>
  scalarToString(Array.isArray(raw) ? raw[0] : raw)

/** One value from a fixed set, or `fallback`. */
export const oneOf = <const T extends readonly [string, ...Array<string>]>(
  values: T,
  fallback: T[number],
) => z.preprocess(oneValue, z.enum(values)).catch(fallback)

/**
 * `a,b`, `['a','b']`, a repeated key mixing both (`['a,b','c']`) or a single scalar, as a list of
 * trimmed strings. Anything else: empty.
 */
const toList = (raw: unknown): Array<string> =>
  (Array.isArray(raw) ? raw : [raw])
    .map(scalarToString)
    .filter((item): item is string => typeof item === 'string')
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter(Boolean)

/**
 * Several values from a fixed set. Unknown ones are dropped (not the whole list), duplicates
 * collapse, and the result follows the order of `values`, so equal selections give equal URLs.
 */
export const pickMany = <const T extends ReadonlyArray<string>>(values: T) =>
  z
    .preprocess(toList, z.array(z.string()))
    .transform(
      (items): Array<T[number]> => values.filter((v) => items.includes(v)),
    )
    .catch([])

const REPLY_TYPE_LABELS =
  'It does not say whether the message is true. rumor = 含有不實訊息, ' +
  'not-rumor = 含有正確訊息, opinionated = 含有個人意見, not-article = 不在查證範圍.'

/**
 * 被認為, several allowed. What it matches depends on the page, as on rumors-site: on the message
 * lists any one of a message's replies (any-of); on a user page that user's own reply; when
 * searching replies the reply itself. Pages pass `describe` the meaning they use.
 */
export const replyTypes = pickMany(REPLY_TYPES).describe(
  'Reply types, any-of: a message matches when any one of its fact-check replies has a ' +
    'selected type. ' +
    REPLY_TYPE_LABELS,
)

/** 被認為 on a user page: the type of this user's own reply to the message. */
export const ownReplyTypes = pickMany(REPLY_TYPES).describe(
  "Reply types of this user's own reply: a message matches when the reply this user wrote " +
    'for it has a selected type. ' +
    REPLY_TYPE_LABELS,
)

/** 被認為 on /search: any-of on a message's replies, or the type of each reply found. */
export const searchReplyTypes = pickMany(REPLY_TYPES).describe(
  'Reply types. Searching messages: any-of, a message matches when any one of its fact-check ' +
    'replies has a selected type. Searching replies: the type of the reply itself. ' +
    REPLY_TYPE_LABELS,
)

/**
 * 篩選條件 limited to the ones a page offers. When both of an exclusive pair are given, the URL
 * cannot say which one the visitor meant, so neither applies.
 */
export const statuses = <const T extends ArticleStatus>(
  offered: ReadonlyArray<T>,
) =>
  pickMany(ARTICLE_STATUSES)
    .transform((items): Array<T> => {
      const shown = items.filter((s): s is T =>
        (offered as ReadonlyArray<ArticleStatus>).includes(s),
      )
      return shown.filter(
        (s) =>
          !EXCLUSIVE_STATUSES.some(
            (pair) =>
              pair.includes(s) &&
              pair.every((p) => (shown as Array<ArticleStatus>).includes(p)),
          ),
      )
    })
    .catch([])

/** 主題: topic ids, sorted, unique and capped. */
export const topics = z
  .preprocess(toList, z.array(z.string()))
  .transform((items) =>
    [...new Set(items.filter((id) => TOPIC_ID.test(id)))]
      .sort()
      .slice(0, MAX_TOPICS),
  )
  .catch([])

/**
 * Free text: control characters become spaces, invisible ones are removed, whitespace
 * collapses, length is capped.
 */
export const keyword = z
  .preprocess(oneValue, z.string())
  .transform((text) =>
    Array.from(
      text
        .replace(/\p{Cc}/gu, ' ')
        .replace(INVISIBLE, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
      .slice(0, MAX_KEYWORD_LENGTH)
      .join('')
      // The cut can land on a space; trim again so parsing the result changes nothing.
      .trimEnd(),
  )
  .catch('')

/** `YYYY-MM-DD` that is a real calendar day (not 2026-02-31). Anything else: absent. */
const isCalendarDay = (text: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return false
  const [y, m, d] = match.slice(1).map(Number) as [number, number, number]
  const date = new Date(0)
  // setUTCFullYear, not Date.UTC, which reads years 0 to 99 as 1900 to 1999.
  date.setUTCFullYear(y, m - 1, d)
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  )
}
const day = z
  .preprocess(oneValue, z.string().refine(isCalendarDay).optional())
  .catch(undefined)

/**
 * 時間: `period`, or `from` / `to` for a custom range. A custom range wins (see normalizeTime), so
 * a link that sets `period` must also clear `from` and `to`, or the period has no effect:
 * `search: (prev) => ({ ...prev, period, from: undefined, to: undefined })`.
 */
export const timeFields = {
  period: z.preprocess(oneValue, z.enum(PERIODS).optional()).catch(undefined),
  from: day,
  to: day,
}

export type TimeFields = { period?: Period; from?: string; to?: string }

/**
 * A custom range wins over `period`, since the visitor picked its days. `from` after `to` is no
 * range at all, so both are dropped and `period`, if any, applies.
 *
 * The three keys are always present, `undefined` when unset. The router lays a page's parsed search
 * over the raw query (`{ ...raw, ...parsed }`), so a key left out would let a rejected value such as
 * `from=garbage` through to `useSearch()`.
 */
export function normalizeTime<T extends TimeFields>(
  search: T,
): T & Required<Record<keyof TimeFields, unknown>> {
  const { period, from, to } = search
  if (from && to && from > to)
    return { ...search, period, from: undefined, to: undefined }
  if (from || to) return { ...search, period: undefined, from, to }
  return { ...search, period, from: undefined, to: undefined }
}

/** A user id (`/user?id=`), or `undefined` when it is missing or not id-shaped. */
export const userId = z
  .preprocess(oneValue, z.string().regex(USER_ID).optional())
  .catch(undefined)
