// The contribution heatmap's days and colour scale. rumors-api counts contributions per
// Taiwan day, from the Sunday on or before 365 days ago until now.

export type Contribution = { date: string; count: number }

/** Colour steps above zero. */
export const CONTRIBUTION_LEVELS = 4

/**
 * Every day of that range, those without contributions included. Each date is local midnight of
 * the Taiwan day's year, month and day, because the calendar reads dates in local time.
 */
export function contributionDays(
  contributions: ReadonlyArray<Contribution>,
  now: Date,
) {
  const counts = new Map(contributions.map((c) => [c.date, c.count]))
  // Taiwan is UTC+8 all year, so the UTC fields of a time 8 hours later are Taiwan's.
  const taiwan = new Date(now.getTime() + 8 * 3_600_000)
  const year = taiwan.getUTCFullYear()
  const month = taiwan.getUTCMonth()
  const today = taiwan.getUTCDate()
  const yearAgo = new Date(year, month, today - 365)

  const days: Array<{ date: Date; day: string; count: number }> = []
  for (let offset = -365 - yearAgo.getDay(); offset <= 0; offset++) {
    const date = new Date(year, month, today + offset)
    const day = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-')
    days.push({ date, day, count: counts.get(day) ?? 0 })
  }
  return days
}

/**
 * The colour step of a day. The scale tops out at the busiest day, held between 8 and 20 as on
 * rumors-site: a quiet year does not paint one contribution dark, and one huge day does not pale
 * the rest.
 */
export function contributionLevel(count: number, busiest: number) {
  const max = Math.min(Math.max(8, busiest), 20)
  return Math.min(
    Math.ceil((count / max) * CONTRIBUTION_LEVELS),
    CONTRIBUTION_LEVELS,
  )
}
