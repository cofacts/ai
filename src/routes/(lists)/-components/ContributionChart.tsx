import { cloneElement, useMemo, useState } from 'react'
import { msg, plural } from '@lingui/core/macro'
import { Plural, useLingui } from '@lingui/react/macro'
import CalendarHeatmap from 'react-calendar-heatmap'

import {
  CONTRIBUTION_LEVELS,
  contributionDays,
  contributionLevel,
} from '../-contributions'
import type { Contribution } from '../-contributions'
import { Button } from '@/components/ui/button'
import { useLocale } from '@/lib/i18n/useLocale'
import { cn } from '@/lib/utils'

const LEVEL_FILL = [
  'fill-surface-selected',
  'fill-chart-series-1/30',
  'fill-chart-series-1/55',
  'fill-chart-series-1/80',
  'fill-chart-series-1',
]

// rumors-site's adjustments to the library's drawing, in the SVG's own units (it scales with the
// card): 9px squares, and where the grid and the names sit.
const CALENDAR_CLASS = cn(
  '[&_text]:fill-text-secondary [&_text]:text-[length:10px]',
  '[&_rect]:h-[9px] [&_rect]:w-[9px]',
  '[&_.react-calendar-heatmap-all-weeks]:[transform:translate(28px,20px)]',
  '[&_.react-calendar-heatmap-weekday-labels]:[transform:translate(5px,20px)]',
  '[&_.react-calendar-heatmap-month-labels]:[transform:translate(30px,5px)]',
)

const dayLabel = (count: number) =>
  msg`${plural(count, { one: '# contribution', other: '# contributions' })}`

type Labels = React.ComponentProps<typeof CalendarHeatmap<Date>>
type MonthLabels = Labels['monthLabels']
type WeekdayLabels = Labels['weekdayLabels']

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
  const [open, setOpen] = useState(true)
  const days = useMemo(
    () => contributionDays(contributions, new Date(now)),
    [contributions, now],
  )
  const total = days.reduce((sum, day) => sum + day.count, 0)
  const busiest = Math.max(0, ...days.map((day) => day.count))

  const month = new Intl.DateTimeFormat(locale, { month: 'short' })
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  const first = days[0]!.date
  const dayBefore = new Date(
    first.getFullYear(),
    first.getMonth(),
    first.getDate() - 1,
  )
  // The width of the library's drawing, so the legend scales the same as the calendar.
  const width = Math.ceil(days.length / 7) * 11 + 29
  const legend = width - 24 - LEVEL_FILL.length * 11

  return (
    <section
      aria-labelledby="contribution-chart-title"
      className="rounded-radius-5 bg-surface-base px-spacing-16"
    >
      <div
        className={cn(
          'flex items-center justify-between gap-spacing-8 py-spacing-12',
          open && 'border-b border-border-strong',
        )}
      >
        <h2
          id="contribution-chart-title"
          className="text-type-ui-m-bold text-text-primary"
        >
          <Plural
            value={total}
            one="# contribution in the last year"
            other="# contributions in the last year"
          />
        </h2>
        <Button
          variant="outline"
          size="icon-touch"
          iconStart={open ? 'keyboard_arrow_down' : 'keyboard_arrow_up'}
          aria-label={t`Contribution calendar`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="border-0"
        />
      </div>
      {open && (
        <div className="py-spacing-8">
          <div className={CALENDAR_CLASS}>
            <CalendarHeatmap
              // The library draws from the day after `startDate`.
              startDate={dayBefore}
              endDate={days.at(-1)!.date}
              values={days}
              showWeekdayLabels
              // January is month 0; 2026 is only a year to format them in.
              monthLabels={
                Array.from({ length: 12 }, (_, i) =>
                  month.format(new Date(2026, i, 1)),
                ) as MonthLabels
              }
              // 4 January 2026 is a Sunday.
              weekdayLabels={
                Array.from({ length: 7 }, (_, i) =>
                  weekday.format(new Date(2026, 0, 4 + i)),
                ) as WeekdayLabels
              }
              classForValue={(value) =>
                LEVEL_FILL[contributionLevel(value?.count ?? 0, busiest)]!
              }
              transformDayElement={(element, value) =>
                cloneElement(
                  element as React.ReactElement<React.SVGProps<SVGRectElement>>,
                  { rx: 1 },
                  value && (
                    <title>{`${value.day}: ${t(dayLabel(value.count))}`}</title>
                  ),
                )
              }
            />
          </div>
          <svg
            viewBox={`0 0 ${width} 11`}
            className="block h-auto w-full [&_text]:fill-text-secondary [&_text]:text-[length:10px]"
            aria-hidden="true"
          >
            <g transform={`translate(${legend}, 0)`}>
              <text x={-4} y={9} textAnchor="end">
                {t({ message: 'Less', context: 'contribution scale' })}
              </text>
              {Array.from({ length: CONTRIBUTION_LEVELS + 1 }, (_, i) => (
                <rect
                  key={i}
                  x={i * 11}
                  y={1}
                  width={9}
                  height={9}
                  rx={1}
                  className={LEVEL_FILL[i]}
                />
              ))}
              <text x={LEVEL_FILL.length * 11 + 2} y={9}>
                {t({ message: 'More', context: 'contribution scale' })}
              </text>
            </g>
          </svg>
        </div>
      )}
    </section>
  )
}
