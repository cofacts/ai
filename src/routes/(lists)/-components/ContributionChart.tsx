import { memo, useMemo, useState } from 'react'
import { msg, plural } from '@lingui/core/macro'
import { Plural, useLingui } from '@lingui/react/macro'
import { Tooltip } from '@base-ui/react/tooltip'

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

// The drawing stops shrinking where its 10-unit text would be under 12px, and scrolls instead.
const MIN_SCALE = 1.2
// The drawing's units, as on rumors-site: 9px squares every 11, right of the weekday names and
// under the month names.
const STEP = 11
const SQUARE = 9
const GRID_X = 28
const GRID_Y = 20
const HEIGHT = 120
const LEGEND_WIDTH = 120
const TEXT_CLASS = '[&_text]:fill-text-secondary [&_text]:text-[length:10px]'

/** Opens a scrolling calendar on the latest weeks. */
const scrollToEnd = (element: HTMLDivElement | null) => {
  if (element) element.scrollLeft = element.scrollWidth
}

const dayLabel = (count: number) =>
  msg`${plural(count, { one: '# contribution', other: '# contributions' })}`

type Days = ReturnType<typeof contributionDays>

/** The day's square that an event came from, if it came from one. */
const squareOf = (target: EventTarget) =>
  (target as Element).closest<SVGRectElement>('rect[data-index]')

// How many days each arrow key moves: a column is a week, a row is a weekday.
const KEY_STEPS: Partial<Record<string, number>> = {
  ArrowLeft: -7,
  ArrowRight: 7,
  ArrowUp: -1,
  ArrowDown: 1,
}

/**
 * The month names and the day squares. Memoised so that moving the tooltip does not redraw a year
 * of squares, and listening once for all of them. An ARIA grid: one tab stop, on the latest day
 * at first, then the arrow keys.
 */
const CalendarGrid = memo(function CalendarGrid({
  days,
  busiest,
  width,
  onPoint,
}: {
  days: Days
  busiest: number
  width: number
  onPoint: (square: SVGRectElement | undefined) => void
}) {
  const { t } = useLingui()
  const locale = useLocale()
  const month = new Intl.DateTimeFormat(locale, { month: 'short' })
  const weeks = Math.ceil(days.length / 7)

  const point = (event: React.SyntheticEvent) => {
    const square = squareOf(event.target)
    if (square) onPoint(square)
  }

  const move = (event: React.KeyboardEvent<SVGGElement>) => {
    const square = squareOf(event.target)
    const step = KEY_STEPS[event.key]
    // With a modifier the key is the browser's, such as Alt+Left to go back.
    const modified = event.altKey || event.ctrlKey || event.metaKey
    if (!square || !step || modified) return
    event.preventDefault()
    const next = event.currentTarget.querySelector<SVGRectElement>(
      `rect[data-index="${Number(square.dataset.index) + step}"]`,
    )
    if (!next) return
    // Set on the elements, not through state, which would redraw every square.
    // Not always `square`: a click focuses a day without making it the tab stop.
    event.currentTarget
      .querySelector('rect[tabindex="0"]')
      ?.setAttribute('tabindex', '-1')
    next.setAttribute('tabindex', '0')
    next.focus()
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${HEIGHT}`}
      style={{ minWidth: width * MIN_SCALE }}
      className={cn('block h-auto w-full', TEXT_CLASS)}
    >
      {/* A month is named over the week before the Sunday that falls in its first 7 days. */}
      <g aria-hidden="true">
        {Array.from({ length: weeks - 1 }, (_, week) => {
          const sunday = days[(week + 1) * 7]!.date
          return (
            sunday.getDate() <= 7 && (
              <text key={week} x={GRID_X + 2 + week * STEP} y={15}>
                {month.format(sunday)}
              </text>
            )
          )
        })}
      </g>
      <g
        role="grid"
        aria-labelledby="contribution-chart-title"
        // Only a mouse hovers. A finger scrolling over the squares would leave the tooltip up.
        onPointerOver={(event) => {
          if (event.pointerType === 'mouse') point(event)
        }}
        onPointerOut={(event) => {
          if (event.pointerType === 'mouse') onPoint(undefined)
        }}
        // A tap, where there is no pointer to hover with.
        onClick={point}
        onFocus={point}
        onBlur={() => onPoint(undefined)}
        onKeyDown={move}
      >
        {Array.from({ length: 7 }, (_, weekday) => (
          <g key={weekday} role="row">
            {Array.from({ length: weeks }, (__, week) => {
              const index = week * 7 + weekday
              const day = days[index]
              return (
                day && (
                  <rect
                    key={day.day}
                    data-index={index}
                    x={GRID_X + week * STEP}
                    y={GRID_Y + weekday * STEP}
                    width={SQUARE}
                    height={SQUARE}
                    rx={1}
                    role="gridcell"
                    tabIndex={index === days.length - 1 ? 0 : -1}
                    aria-label={`${day.day}: ${t(dayLabel(day.count))}`}
                    className={cn(
                      'hover:stroke-border-strong hover:stroke-1',
                      LEVEL_FILL[contributionLevel(day.count, busiest)],
                    )}
                  />
                )
              )
            })}
          </g>
        ))}
      </g>
    </svg>
  )
})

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
  const [pointed, setPointed] = useState<SVGRectElement>()
  const days = useMemo(
    () => contributionDays(contributions, new Date(now)),
    [contributions, now],
  )
  const total = days.reduce((sum, day) => sum + day.count, 0)
  const busiest = Math.max(0, ...days.map((day) => day.count))

  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  // The days start on a Sunday, so every seven are one column.
  const weeks = Math.ceil(days.length / 7)
  // A column of room to spare after the last week.
  const width = GRID_X + weeks * STEP + 1
  const legend = width - 24 - LEVEL_FILL.length * STEP
  const pointedDay = pointed && days[Number(pointed.dataset.index)]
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
          onClick={() => {
            setPointed(undefined)
            setOpen(!open)
          }}
          className="border-0"
        />
      </div>
      {open && (
        <div className="py-spacing-8 select-none">
          <div className="relative">
            <div
              ref={scrollToEnd}
              className="overflow-x-auto"
              // Scrolling to a focused square keeps it clear of the weekday names.
              style={{ scrollPaddingLeft: GRID_X * MIN_SCALE }}
            >
              <CalendarGrid
                days={days}
                busiest={busiest}
                width={width}
                onPoint={setPointed}
              />
            </div>
            <svg
              viewBox={`0 0 ${GRID_X} ${HEIGHT}`}
              style={{ width: scaled(GRID_X) }}
              className={cn(
                'pointer-events-none absolute top-0 left-0 h-auto bg-surface-base',
                TEXT_CLASS,
              )}
              aria-hidden="true"
            >
              {/* Monday, Wednesday and Friday, apart from the grid so that they stay put while it
                  scrolls. 4 January 2026 is a Sunday. */}
              {[1, 3, 5].map((day) => (
                <text key={day} x={5} y={GRID_Y + 10 + day * STEP}>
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
                anchor={pointed}
                sideOffset={8}
                className="z-50"
              >
                <Tooltip.Popup className="rounded-radius-5 bg-surface-dark px-spacing-8 py-spacing-4 text-type-ui-s text-text-on-dark">
                  {pointedDay &&
                    `${pointedDay.day}: ${t(dayLabel(pointedDay.count))}`}
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
          <svg
            viewBox={`${width - LEGEND_WIDTH} 0 ${LEGEND_WIDTH} ${STEP}`}
            style={{ width: scaled(LEGEND_WIDTH) }}
            className={cn('ml-auto block h-auto', TEXT_CLASS)}
            aria-hidden="true"
          >
            <g transform={`translate(${legend}, 0)`}>
              <text x={-4} y={9} textAnchor="end">
                {t({ message: 'Less', context: 'contribution scale' })}
              </text>
              {Array.from({ length: CONTRIBUTION_LEVELS + 1 }, (_, i) => (
                <rect
                  key={i}
                  x={i * STEP}
                  y={1}
                  width={SQUARE}
                  height={SQUARE}
                  rx={1}
                  className={LEVEL_FILL[i]}
                />
              ))}
              <text x={LEVEL_FILL.length * STEP + 2} y={9}>
                {t({ message: 'More', context: 'contribution scale' })}
              </text>
            </g>
          </svg>
        </div>
      )}
    </section>
  )
}
