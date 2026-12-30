// The contribution heatmap's calendar. rumors-api counts contributions per UTC day, from the Sunday
// on or before 365 days ago until now, so the grid is laid out in UTC over the same days.

export type Contribution = { date: string; count: number }

export type ContributionDay = Contribution & { level: number }

const DAY_MS = 86_400_000

/** Colour steps above zero. */
export const CONTRIBUTION_LEVELS = 4

/**
 * The days up to `now` in weeks of seven, Sunday first; the last week stops at today. The colour
 * scale tops out at the busiest day, held between 8 and 20 as on rumors-site: a quiet year does
 * not paint one contribution dark, and one huge day does not pale the rest.
 */
export function contributionWeeks(
  contributions: ReadonlyArray<Contribution>,
  now: Date,
): Array<Array<ContributionDay>> {
  const counts = new Map(contributions.map((c) => [c.date, c.count]))
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  )
  const yearAgo = today - 365 * DAY_MS
  const start = yearAgo - new Date(yearAgo).getUTCDay() * DAY_MS
  const max = Math.min(Math.max(8, ...counts.values()), 20)

  const weeks: Array<Array<ContributionDay>> = []
  for (let time = start; time <= today; time += DAY_MS) {
    const date = new Date(time).toISOString().slice(0, 10)
    const count = counts.get(date) ?? 0
    // The first day is a Sunday, so a week is there before any day goes into it.
    if (new Date(time).getUTCDay() === 0) weeks.push([])
    weeks.at(-1)!.push({
      date,
      count,
      level: Math.min(
        Math.ceil((count / max) * CONTRIBUTION_LEVELS),
        CONTRIBUTION_LEVELS,
      ),
    })
  }
  return weeks
}
