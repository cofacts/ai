import { useId, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { Plural, useLingui } from '@lingui/react/macro'
import { curveMonotoneX, line } from 'd3-shape'

import { COFACTS_LINE_SOURCE } from '../-viewTrend'
import type { PointerEvent } from 'react'
import type { DailyViews, ViewTrend } from '../-viewTrend'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { useLocale } from '@/lib/i18n/useLocale'
import { cn } from '@/lib/utils'

export type ViewChartProps = {
  /** The last 30 days, from `buildViewTrend`. */
  trend: ViewTrend
  className?: string
}

// rumors-site's names of the LIFF apps that show Cofacts messages in LINE.
const LINE_SOURCE_LABEL: Partial<Record<string, ReturnType<typeof msg>>> = {
  [COFACTS_LINE_SOURCE]: msg({ context: 'TrendPlot', message: 'Cofacts' }),
  meiyu: msg({ context: 'TrendPlot', message: 'Auntie Meiyu' }),
  tmcheck: msg({ context: 'TrendPlot', message: 'Dr.Message' }),
}
const UNKNOWN_SOURCE_LABEL = msg({ context: 'TrendPlot', message: 'Unknown' })

/** Penpot writes a date under every third day. */
const DAYS_PER_TICK = 3

/**
 * Penpot Feedback/ViewChart and Feedback/Chart-Mobile as one responsive component: the web
 * visits and LINE inquiries of a message over the last 30 days. The header button folds the
 * chart away (rumors-site's TrendPlot); the totals stay.
 *
 * The chart and its legend are `aria-hidden`; a sentence with the same totals replaces them for
 * screen readers. The SVG is stretched over a 100 × 100 viewBox and everything else is placed in
 * percent, so the server renders it at any width without measuring.
 */
export function ViewChart({ trend, className }: ViewChartProps) {
  const { t } = useLingui()
  const number = new Intl.NumberFormat(useLocale())
  const [open, setOpen] = useState(true)
  const id = useId()
  const titleId = `${id}-title`
  const totalId = `${id}-total`
  const chartId = `${id}-chart`

  const totalWebVisits = number.format(trend.webTotal)
  const totalLineVisits = number.format(trend.lineTotal)
  const totalVisits = number.format(trend.webTotal + trend.lineTotal)

  return (
    <div
      className={cn('flex flex-col gap-spacing-16 lg:gap-spacing-8', className)}
    >
      <div className="flex items-center justify-between gap-spacing-16">
        <h3 id={titleId} className="text-type-heading-xs text-text-primary">
          {t`Views in the past 30 days`}
        </h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={chartId}
          // 「近30日圖表 45 次瀏覽」: the number alone doesn't say what the button opens.
          aria-labelledby={`${titleId} ${totalId}`}
          onClick={() => setOpen(!open)}
          // ::after makes the 20px row a 44px touch target.
          className="relative flex shrink-0 items-center gap-spacing-4 rounded-radius-2 text-type-ui-s text-text-secondary after:absolute after:inset-x-0 after:-inset-y-spacing-12 after:content-[''] lg:after:hidden"
        >
          <span id={totalId}>{t`Total Visit: ${totalVisits}`}</span>
          <MaterialIcon
            name={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
            className="text-icon-default"
          />
        </button>
      </div>

      <p className="sr-only">
        {t`Web visits in the past 30 days: ${totalWebVisits}. LINE inquiries: ${totalLineVisits}.`}
      </p>

      <div id={chartId} aria-hidden="true" hidden={!open}>
        <LineChart days={trend.days} />
      </div>

      <ul
        aria-hidden="true"
        className="flex flex-wrap gap-x-spacing-16 gap-y-spacing-8 text-type-ui-s text-text-primary"
      >
        <li className="flex items-center gap-spacing-8">
          <span className="size-[10px] rounded-full bg-chart-series-2" />
          {t`Line Inquery: ${totalLineVisits}`}
        </li>
        <li className="flex items-center gap-spacing-8">
          <span className="size-[10px] rounded-full bg-chart-series-1" />
          {t`Web Visit: ${totalWebVisits}`}
        </li>
      </ul>
    </div>
  )
}

/** Holds the open chart's height while its data loads, so the page below doesn't jump. */
export function ViewChartPlaceholder({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('h-[155px] lg:h-[186px]', className)}
    />
  )
}

function LineChart({ days }: { days: Array<DailyViews> }) {
  const locale = useLocale()
  const [hovered, setHovered] = useState<number | null>(null)
  const hoveredDay = hovered === null ? undefined : days[hovered]

  const number = new Intl.NumberFormat(locale)
  // A day is a plain YYYY-MM-DD, which Date reads as midnight UTC.
  const monthDay = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    month: 'numeric',
    day: 'numeric',
  })

  // Both lines share the one axis Penpot draws. Its top is the highest day rounded up to a
  // ten (rumors-site), so the middle label is a whole number.
  const highest = Math.max(...days.flatMap((d) => [d.webVisits, d.lineVisits]))
  const top = Math.max(Math.ceil(highest / 10) * 10, 10)
  const last = days.length - 1
  const x = (i: number) => (i / last) * 100
  const y = (visits: number) => 100 - (visits / top) * 100
  const series = [
    { stroke: 'stroke-chart-series-1', visits: days.map((d) => d.webVisits) },
    { stroke: 'stroke-chart-series-2', visits: days.map((d) => d.lineVisits) },
  ]
  const linePath = line<number>()
    .x((_, i) => x(i))
    .y((visits) => y(visits))
    .curve(curveMonotoneX)
  const dayTicks = days.flatMap(({ date }, i) =>
    i % DAYS_PER_TICK === 0 ? [{ i, date }] : [],
  )

  const hover = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const day = Math.round(((event.clientX - left) / width) * last)
    setHovered(Math.min(Math.max(day, 0), last))
  }

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-spacing-8 gap-y-spacing-12 pt-spacing-4 text-type-ui-xs text-text-tertiary">
      {/* Each 12px label is centered on its gridline. */}
      <div className="-my-[6px] flex flex-col justify-between text-right">
        {[top, top / 2, 0].map((tick) => (
          <span key={tick}>{number.format(tick)}</span>
        ))}
      </div>

      <div
        // Half a dot sticks out past the last day. Touch: drag sideways to read the days.
        className="relative mr-spacing-4 h-[57px] touch-pan-y lg:h-[104px]"
        onPointerDown={hover}
        onPointerMove={hover}
        onPointerLeave={() => setHovered(null)}
        onPointerCancel={() => setHovered(null)}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible fill-none [&_path]:[vector-effect:non-scaling-stroke]"
        >
          <path
            className="stroke-border-subtle stroke-1"
            d={[
              ...[...dayTicks.map(({ i }) => i), last].map(
                (i) => `M${x(i)},0V100`,
              ),
              ...[0, 50, 100].map((gridY) => `M0,${gridY}H100`),
            ].join('')}
          />
          {series.map(({ stroke, visits }) => (
            <g key={stroke} className={stroke}>
              <path
                className="stroke-1 lg:stroke-2"
                d={linePath(visits) ?? undefined}
              />
              {/* A zero-length line with round caps is a dot that doesn't stretch. */}
              <path
                strokeLinecap="round"
                className="stroke-[4px] lg:stroke-[7px]"
                d={visits.map((v, i) => `M${x(i)},${y(v)}h0`).join('')}
              />
            </g>
          ))}
        </svg>
        {hovered !== null && hoveredDay && (
          <>
            <div
              className="pointer-events-none absolute inset-y-0 w-px bg-border-strong"
              style={{ left: `${x(hovered)}%` }}
            />
            <DayTooltip
              day={hoveredDay}
              // Opens toward the middle, so it stays inside the chart.
              className="mx-spacing-12"
              style={
                hovered < days.length / 2
                  ? { left: `${x(hovered)}%` }
                  : { right: `${100 - x(hovered)}%` }
              }
            />
          </>
        )}
      </div>

      <div className="relative col-start-2 mr-spacing-4 h-[12px]">
        {dayTicks.map(({ i, date }, tickIndex) => (
          <span
            key={i}
            className={cn(
              'absolute -translate-x-1/2 whitespace-nowrap',
              // Ten dates don't fit on a phone: every other one shows there.
              tickIndex % 2 === 1 && 'hidden lg:inline',
            )}
            style={{ left: `${x(i)}%` }}
          >
            {monthDay.format(new Date(date))}
          </span>
        ))}
      </div>
    </div>
  )
}

/** One day's numbers, with the LINE count split by source, as on rumors-site. */
function DayTooltip({
  day,
  className,
  style,
}: {
  day: DailyViews
  className?: string
  style: { left?: string; right?: string }
}) {
  const { t } = useLingui()
  const date = new Intl.DateTimeFormat(useLocale(), {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).format(new Date(day.date))

  return (
    <div
      className={cn(
        'pointer-events-none absolute top-0 z-10 rounded-radius-2 bg-surface-inverse px-spacing-12 py-spacing-4 text-type-caption whitespace-nowrap text-text-inverse',
        className,
      )}
      style={style}
    >
      <p className="text-center">{date}</p>
      <dl className="grid grid-cols-[auto_auto] gap-x-spacing-8">
        <dt>{t`Web Visit`}</dt>
        <dd className="text-right">
          <VisitCount value={day.webVisits} />
        </dd>
        <dt>{t`Line Inquiry`}</dt>
        <dd className="text-right">
          <VisitCount value={day.lineVisits} />
        </dd>
        {day.lineSources.map(({ source, visits }, i) => (
          <div key={i} className="contents">
            <dt>- {t(LINE_SOURCE_LABEL[source] ?? UNKNOWN_SOURCE_LABEL)}</dt>
            <dd className="text-right">
              <VisitCount value={visits} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function VisitCount({ value }: { value: number }) {
  return (
    <Plural context="LineChart" value={value} one="# time" other="# times" />
  )
}
