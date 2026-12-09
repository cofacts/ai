import type { TimeFields } from './fields'
import type { Period } from './values'

/**
 * Elasticsearch date math for the start of the Taiwan day 1, 7 or 30 days back: shift `now` to
 * Taiwan time (+8h), go back, round down to the day, and shift back (-8h).
 */
const PERIOD_DATE_MATH: Record<Period, string> = {
  '1d': 'now+8h-1d/d-8h',
  '7d': 'now+8h-7d/d-8h',
  '30d': 'now+8h-30d/d-8h',
}

export type TimeRange = { GTE?: string; LTE?: string }

/**
 * The `TimeRangeInput` for a parsed search, or `undefined` for no limit. The page decides which
 * time field it goes to (see the schemas in pages.ts).
 *
 * Days are Taiwan days, as dates are everywhere in this app (`Asia/Taipei`, see lib/timeAgo.ts).
 * rumors-api passes these values to Elasticsearch with no time zone, which would read a bare
 * `2026-10-31` or `now-7d/d` as a UTC day, starting at 08:00 in Taiwan. So:
 *
 * - A `period` is date math that rounds to the Taiwan day (`now+8h-7d/d-8h`). The API resolves
 *   `now`, so the value is the same on server and browser and a query key built from it never
 *   changes.
 * - Custom days carry the offset: `from` starts at 00:00 and `to` ends at 23:59:59.999, UTC+8.
 */
export function resolveTimeRange(search: TimeFields): TimeRange | undefined {
  if (search.from || search.to) {
    const range: TimeRange = {}
    if (search.from) range.GTE = `${search.from}T00:00:00.000+08:00`
    if (search.to) range.LTE = `${search.to}T23:59:59.999+08:00`
    return range
  }
  return search.period ? { GTE: PERIOD_DATE_MATH[search.period] } : undefined
}
