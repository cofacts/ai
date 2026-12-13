// The data behind ViewChart: rumors-api's daily analytics as the last 30 days, one
// entry per day. Ported from rumors-site's TrendPlot, which counts 31 days; the new
// design and the accessibility guide say 近 30 日.

export const VIEW_TREND_DAYS = 30

const DAY = 24 * 60 * 60 * 1000

/** One row of rumors-api's `Article.stats`. A day nobody visited has no row. */
export type DailyStats = {
  date: string
  webVisit?: number | null
  lineVisit?: number | null
  liffVisit?: number | null
  liff: ReadonlyArray<{ source: string; visit?: number | null }>
}

export type LineSource = { source: string; visits: number }

export type DailyViews = {
  /** The day in Taipei, YYYY-MM-DD. */
  date: string
  webVisits: number
  /** Asked in LINE: the Cofacts chatbot plus the LIFF pages of every source. */
  lineVisits: number
  /** Where lineVisits came from; sources without a visit are left out. */
  lineSources: Array<LineSource>
}

export type ViewTrend = {
  /** VIEW_TREND_DAYS entries, oldest first; the last one is the day of `now`. */
  days: Array<DailyViews>
  webTotal: number
  lineTotal: number
}

/** LineSource.source for the Cofacts chatbot itself; the others are LIFF sources. */
export const COFACTS_LINE_SOURCE = 'cofacts'

// Days are Taipei days, as rumors-api records them, on the server (UTC) and in the
// browser alike. en-CA writes a date as YYYY-MM-DD.
const taipeiDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * The 30 days that end on the day of `now`, with zeros for days without a row. Pass the
 * time the stats were fetched as `now`, so SSR and the browser draw the same days.
 */
export function buildViewTrend(
  stats: ReadonlyArray<DailyStats | null> | null | undefined,
  now: Date,
): ViewTrend {
  const byDay = new Map<string, DailyStats>()
  for (const row of stats ?? []) {
    if (row) byDay.set(taipeiDay.format(new Date(row.date)), row)
  }

  // Taipei has no daylight saving time, so every day is 24 hours.
  const days = Array.from({ length: VIEW_TREND_DAYS }, (_, i) => {
    const daysAgo = VIEW_TREND_DAYS - 1 - i
    const date = taipeiDay.format(new Date(now.getTime() - daysAgo * DAY))
    const row = byDay.get(date)
    const lineSources = row
      ? [
          { source: COFACTS_LINE_SOURCE, visits: row.lineVisit ?? 0 },
          ...row.liff.map(({ source, visit }) => ({
            source,
            visits: visit ?? 0,
          })),
        ].filter(({ visits }) => visits > 0)
      : []
    return {
      date,
      webVisits: row?.webVisit ?? 0,
      lineVisits: (row?.lineVisit ?? 0) + (row?.liffVisit ?? 0),
      lineSources,
    }
  })

  return {
    days,
    webTotal: days.reduce((sum, day) => sum + day.webVisits, 0),
    lineTotal: days.reduce((sum, day) => sum + day.lineVisits, 0),
  }
}
