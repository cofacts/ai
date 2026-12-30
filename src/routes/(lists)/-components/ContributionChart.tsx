import { useCallback, useMemo } from 'react'
import { msg, plural } from '@lingui/core/macro'
import { Plural, useLingui } from '@lingui/react/macro'

import { CONTRIBUTION_LEVELS, contributionWeeks } from '../-contributions'
import type { Contribution } from '../-contributions'
import { useLocale } from '@/lib/i18n/useLocale'
import { cn } from '@/lib/utils'

const CELL = 10
const STEP = 12
/** Room for the month names above the grid. */
const TOP = 16

const LEVEL_FILL = [
  'fill-surface-selected',
  'fill-chart-series-1/30',
  'fill-chart-series-1/55',
  'fill-chart-series-1/80',
  'fill-chart-series-1',
]

const dayLabel = (count: number) =>
  msg`${plural(count, { one: '# contribution', other: '# contributions' })}`

export type ContributionChartProps = {
  contributions: ReadonlyArray<Contribution>
  /** The time the counts were read, as an ISO string. */
  now: string
}

/** A year of a user's contributions, one square a day, as on rumors-site's profile page. */
export function ContributionChart({
  contributions,
  now,
}: ContributionChartProps) {
  const { t } = useLingui()
  const locale = useLocale()
  const weeks = useMemo(
    () => contributionWeeks(contributions, new Date(now)),
    [contributions, now],
  )
  const total = weeks.flat().reduce((sum, day) => sum + day.count, 0)
  const month = new Intl.DateTimeFormat(locale, {
    month: 'short',
    timeZone: 'UTC',
  })
  // Narrow screens scroll sideways; start at the newest week.
  const showLatest = useCallback((node: HTMLDivElement | null) => {
    if (node) node.scrollLeft = node.scrollWidth
  }, [])
  const summary = (
    <Plural
      value={total}
      one="# contribution in the last year"
      other="# contributions in the last year"
    />
  )
  const width = weeks.length * STEP

  return (
    <section
      aria-labelledby="contribution-chart-title"
      className="flex flex-col gap-spacing-8 rounded-radius-5 bg-surface-base p-spacing-16"
    >
      <h2
        id="contribution-chart-title"
        className="text-type-ui-m-bold text-text-primary"
      >
        {summary}
      </h2>
      <div
        ref={showLatest}
        // Focusable, so the keyboard can scroll it.
        tabIndex={0}
        role="group"
        aria-label={t`Contribution calendar`}
        className="overflow-x-auto"
      >
        <svg
          width={width}
          height={TOP + 7 * STEP}
          className="mx-auto block"
          role="img"
          aria-labelledby="contribution-chart-title"
        >
          {weeks.map((week, x) => {
            const first = week.find((day) => day.date.endsWith('-01'))
            return (
              <g key={x} transform={`translate(${x * STEP}, 0)`}>
                {/* The last two columns have no room for a name. */}
                {first && x < weeks.length - 2 && (
                  <text
                    y={10}
                    className="fill-text-secondary text-type-caption"
                  >
                    {month.format(new Date(first.date))}
                  </text>
                )}
                {week.map((day, y) => (
                  <rect
                    key={day.date}
                    y={TOP + y * STEP}
                    width={CELL}
                    height={CELL}
                    rx={1}
                    className={LEVEL_FILL[day.level]}
                  >
                    <title>{`${day.date}: ${t(dayLabel(day.count))}`}</title>
                  </rect>
                ))}
              </g>
            )
          })}
        </svg>
      </div>
      <div
        aria-hidden="true"
        className="flex items-center justify-end gap-spacing-4 text-type-caption text-text-secondary"
      >
        <span>{t({ message: 'Less', context: 'contribution scale' })}</span>
        <svg width={(CONTRIBUTION_LEVELS + 1) * STEP} height={CELL}>
          {LEVEL_FILL.map((fill, i) => (
            <rect
              key={fill}
              x={i * STEP}
              width={CELL}
              height={CELL}
              rx={1}
              className={cn(fill)}
            />
          ))}
        </svg>
        <span>{t({ message: 'More', context: 'contribution scale' })}</span>
      </div>
    </section>
  )
}
