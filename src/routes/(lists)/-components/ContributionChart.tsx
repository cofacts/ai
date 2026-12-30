import { cloneElement, useMemo, useState } from 'react'
import { msg, plural } from '@lingui/core/macro'
import { Plural, useLingui } from '@lingui/react/macro'
import { Tooltip } from '@base-ui/react/tooltip'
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
// card): 9px squares, and where the grid and the month names sit.
const CALENDAR_CLASS = cn(
  '[&_text]:fill-text-secondary [&_text]:text-[length:10px]',
  '[&_rect]:h-[9px] [&_rect]:w-[9px]',
  '[&_rect:hover]:stroke-border-strong [&_rect:hover]:stroke-1',
  '[&_.react-calendar-heatmap-all-weeks]:[transform:translate(28px,20px)]',
  '[&_.react-calendar-heatmap-month-labels]:[transform:translate(30px,5px)]',
)

// The drawing stops shrinking where its 10-unit text would be under 12px, and scrolls instead.
const MIN_SCALE = 1.2
// In the SVG's own units: the column of weekday names left of the grid, and the legend.
const WEEKDAY_WIDTH = 28
const LEGEND_WIDTH = 120
// The library leaves its own weekday names blank; ours stay put while the grid scrolls.
const NO_WEEKDAY_LABELS = Array<string>(7).fill('') as WeekdayLabels

/** Opens a scrolling calendar on the latest weeks. */
const scrollToEnd = (element: HTMLDivElement | null) => {
  if (element) element.scrollLeft = element.scrollWidth
}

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
  // One tooltip for the whole year, moved to the square pointed at.
  const [pointed, setPointed] = useState<{
    square: Element
    day: string
    count: number
  }>()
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
  /** `units` of the drawing as CSS, at the calendar's own scale. */
  const scaled = (units: number) =>
    `max(${(units / width) * 100}%, ${units * MIN_SCALE}px)`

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
          className="text-type-ui-s-bold text-text-primary"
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
        <div className="py-spacing-8 select-none">
          <div className="relative">
            <div
              ref={scrollToEnd}
              role="group"
              aria-labelledby="contribution-chart-title"
              // Lets the keyboard scroll it.
              tabIndex={0}
              className="overflow-x-auto"
            >
              <div
                className={CALENDAR_CLASS}
                style={{ minWidth: width * MIN_SCALE }}
              >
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
                  weekdayLabels={NO_WEEKDAY_LABELS}
                  classForValue={(value) =>
                    LEVEL_FILL[contributionLevel(value?.count ?? 0, busiest)]!
                  }
                  transformDayElement={(element, value) => {
                    if (!value) return element as React.ReactElement
                    const { day, count } = value
                    const point = (event: React.SyntheticEvent) =>
                      setPointed({ square: event.currentTarget, day, count })
                    return cloneElement(
                      element as React.ReactElement<
                        React.SVGProps<SVGRectElement>
                      >,
                      {
                        rx: 1,
                        role: 'img',
                        'aria-label': `${day}: ${t(dayLabel(count))}`,
                        onPointerEnter: point,
                        // A tap, where there is no pointer to hover with.
                        onClick: point,
                        onPointerLeave: (event: React.PointerEvent) => {
                          if (event.pointerType === 'mouse')
                            setPointed(undefined)
                        },
                      },
                    )
                  }}
                />
              </div>
            </div>
            <svg
              viewBox={`0 0 ${WEEKDAY_WIDTH} 120`}
              style={{ width: scaled(WEEKDAY_WIDTH) }}
              className="pointer-events-none absolute top-0 left-0 h-auto bg-surface-base [&_text]:fill-text-secondary [&_text]:text-[length:10px]"
              aria-hidden="true"
            >
              {/* Monday, Wednesday and Friday; 4 January 2026 is a Sunday. */}
              {[1, 3, 5].map((day) => (
                <text key={day} x={5} y={30 + day * 11}>
                  {weekday.format(new Date(2026, 0, 4 + day))}
                </text>
              ))}
            </svg>
          </div>
          <Tooltip.Root
            open={!!pointed}
            onOpenChange={(next) => {
              if (!next) setPointed(undefined)
            }}
          >
            <Tooltip.Portal>
              <Tooltip.Positioner
                anchor={pointed?.square}
                sideOffset={8}
                className="z-50"
              >
                <Tooltip.Popup className="rounded-radius-5 bg-surface-dark px-spacing-8 py-spacing-4 text-type-ui-s text-text-on-dark">
                  {pointed && `${pointed.day}: ${t(dayLabel(pointed.count))}`}
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
          <svg
            viewBox={`${width - LEGEND_WIDTH} 0 ${LEGEND_WIDTH} 11`}
            style={{ width: scaled(LEGEND_WIDTH) }}
            className="ml-auto block h-auto [&_text]:fill-text-secondary [&_text]:text-[length:10px]"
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
