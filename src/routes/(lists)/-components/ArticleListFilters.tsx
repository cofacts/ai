import { useEffect, useId, useState } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { msg } from '@lingui/core/macro'
import { Plural, useLingui } from '@lingui/react/macro'
import {
  MEDIA_TYPE_LABELS,
  PERIOD_LABELS,
  REPLY_TYPE_OPTIONS,
  SORT_LABELS,
  STATUS_LABELS,
  toggle,
  toggleStatus,
} from '../-lib'
import type { ListSort } from '../-lib'
import type { ReactElement, ReactNode } from 'react'
import type { MessageDescriptor } from '@lingui/core'

import type {
  ArticleListSearch,
  ArticleStatus,
  Period,
} from '@/lib/search-params'
import { StatusIcon } from '@/components/icons/StatusIcon'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  LOGIN_ONLY_STATUSES,
  MEDIA_TYPES,
  PERIODS,
  articleListDefaults,
} from '@/lib/search-params'
import { cn } from '@/lib/utils'

export type Topic = { id: string; title: string }

/** The rows of badges: 格式, 篩選條件, 被認為 and 主題. */
export type BadgeGroup = 'media' | 'status' | 'replyType' | 'topic'

const ALL_BADGE_GROUPS: ReadonlyArray<BadgeGroup> = [
  'media',
  'status',
  'replyType',
  'topic',
]

/**
 * The search the filters show and change: /articles' fields, with any list page's 排序. A page
 * whose search lacks a field fills it with /articles' default.
 */
export type FilterSearch = Omit<ArticleListSearch, 'sort'> & { sort: ListSort }

/** A change to the search params, from the latest ones. */
export type SearchUpdate = (prev: FilterSearch) => Partial<FilterSearch>

type FiltersProps = {
  /**
   * The page's search. /replies' search fits this type too: it has the same fields, with fewer
   * statuses and sorts.
   */
  search: FilterSearch
  /** The 篩選條件 badges this page offers, in order. */
  statuses: ReadonlyArray<ArticleStatus>
  /** The 排序 choices this page offers, in order. None: the page has a fixed order and no 排序. */
  sorts: ReadonlyArray<ListSort>
  /** Labels for 排序 choices that this page names differently from the other lists. */
  sortLabels?: Partial<Record<ListSort, MessageDescriptor>>
  /**
   * The rows of badges this page offers. All four unless a page names fewer. None: only 時間 and
   * 排序 show, and there is no 篩選 panel on mobile.
   */
  groups?: ReadonlyArray<BadgeGroup>
  /** 主題's choices. Empty while they load: the 主題 control is then disabled. */
  topics: ReadonlyArray<Topic>
  /**
   * Without a login, 我查核過的, 我沒查過的 and 我送出的 are disabled (they would match nothing)
   * and show as not chosen, even if the URL has them: the query skips them, so showing them
   * chosen would claim a filter that is not applied. The URL keeps them, so they apply again
   * after logging in.
   */
  loggedIn: boolean
  /**
   * Applies a change to the search params (the route navigates). It is computed from the latest
   * search, so quick clicks in a row each add to the one before.
   */
  onChange: (update: SearchUpdate) => void
  /**
   * The mobile panel's choices before 顯示 N 則結果 applies them, so the route can count them;
   * `null` when the panel closes.
   */
  onDraftChange: (draft: FilterSearch | null) => void
  /** How many messages the draft matches; `undefined` while counting. */
  draftCount: number | undefined
}

/**
 * The filters of the list pages. On desktop, Penpot `Doubious Message-1440`: 時間 and 排序, then rows
 * of badges (格式, 篩選條件, 被認為) and 主題, applied on click. On mobile, `Doubious
 * Message-Mobile` shows only 時間 and 排序; the other filters are in a panel (Penpot `Latest
 * replies` › `filter=mobile`) opened by a 篩選 button that floats at the bottom right, as on
 * rumors-site. Choices there apply only with 顯示 N 則結果.
 */
export function ArticleListFilters({
  search,
  statuses,
  sorts,
  sortLabels,
  groups = ALL_BADGE_GROUPS,
  topics,
  loggedIn,
  onChange,
  onDraftChange,
  draftCount,
}: FiltersProps) {
  const { t } = useLingui()
  return (
    <>
      {/* Mobile: 時間 and 排序 under the title, with a line under them. */}
      <div className="border-b border-border-subtle pb-spacing-16 md:hidden">
        <TimeAndSort
          search={search}
          sorts={sorts}
          sortLabels={sortLabels}
          onChange={onChange}
          stretch
        />
      </div>

      <section
        aria-label={t`Filter`}
        className="hidden flex-col gap-spacing-16 py-spacing-24 md:flex"
      >
        <div className="flex flex-wrap items-center gap-x-spacing-48 gap-y-spacing-16">
          <TimeAndSort
            search={search}
            sorts={sorts}
            sortLabels={sortLabels}
            onChange={onChange}
            labelled
          />
        </div>
        {groups.length > 0 && (
          <>
            <hr className="border-border-subtle" />
            <BadgeFilters
              value={search}
              statuses={statuses}
              groups={groups}
              onChange={onChange}
              topics={topics}
              loggedIn={loggedIn}
              layout="rows"
            />
          </>
        )}
      </section>

      {groups.length > 0 && (
        <MobileFilterPanel
          search={search}
          statuses={statuses}
          groups={groups}
          topics={topics}
          loggedIn={loggedIn}
          // Only the panel's own filters: 時間 and 排序 stay as the URL has them now, even if they
          // changed after the panel opened.
          onApply={(draft) =>
            onChange(() => ({
              status: draft.status,
              replyType: draft.replyType,
              media: draft.media,
              topic: draft.topic,
            }))
          }
          onDraftChange={onDraftChange}
          draftCount={draftCount}
        />
      )}
    </>
  )
}

/** 時間's choices. Only a period and the days of 自訂範圍 are in the URL; none is 時間不限. */
type TimeChoice = 'all' | Period | 'custom'

const TIME_CHOICES: ReadonlyArray<TimeChoice> = ['all', ...PERIODS, 'custom']

const TIME_LABELS: Record<TimeChoice, MessageDescriptor> = {
  all: msg({ message: 'All', context: 'Time range dropdown' }),
  ...PERIOD_LABELS,
  custom: msg({ message: 'Custom', context: 'Time range dropdown' }),
}

/** 時間 (with the days of a custom range) and 排序, when the page offers one. */
function TimeAndSort({
  search,
  sorts,
  sortLabels,
  onChange,
  labelled = false,
  stretch = false,
}: {
  search: FilterSearch
  sorts: ReadonlyArray<ListSort>
  sortLabels: FiltersProps['sortLabels']
  onChange: (update: SearchUpdate) => void
  /** Desktop shows 時間 / 排序 beside the controls; mobile names them only for screen readers. */
  labelled?: boolean
  /** Mobile: the two selects share the row. */
  stretch?: boolean
}) {
  // The URL holds only `from` and `to`, so 自訂範圍 without a day yet is not in it. Remember
  // that it was chosen, and for which time in the URL: once the URL's time changes (a day is
  // picked, Back, another choice) the control follows the URL again.
  const hasDays = !!(search.from || search.to)
  const timeKey = `${search.period ?? ''}|${search.from ?? ''}|${search.to ?? ''}`
  const [customChosenAt, setCustomChosenAt] = useState<string | null>(null)
  const customShown = hasDays || customChosenAt === timeKey
  const choice: TimeChoice = customShown ? 'custom' : (search.period ?? 'all')
  const id = useId()
  const { t } = useLingui()

  return (
    <>
      {/* 48px between 時間 and 排序 on desktop, as in Penpot; on mobile the two share the row. */}
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-spacing-48 gap-y-spacing-16',
          stretch && 'gap-spacing-12',
        )}
      >
        <div
          className={cn(
            'flex items-center gap-spacing-20',
            stretch && 'flex-1',
          )}
        >
          {labelled && (
            <span
              id={`${id}-range`}
              className="text-type-ui-m text-text-secondary"
            >
              {t`Time`}
            </span>
          )}
          <Select
            items={TIME_CHOICES.map((c) => ({
              value: c,
              label: t(TIME_LABELS[c]),
            }))}
            value={choice}
            onValueChange={(value) => {
              const next = value as TimeChoice
              if (next === 'custom') {
                // Until a day is picked the range has no limit, so a period must not stay on.
                setCustomChosenAt('||')
                if (search.period) onChange(() => ({ period: undefined }))
                return
              }
              setCustomChosenAt(null)
              // Days win over a period, so a period clears them.
              onChange(() => ({
                period: next === 'all' ? undefined : next,
                from: undefined,
                to: undefined,
              }))
            }}
          >
            <SelectTrigger
              aria-label={labelled ? undefined : t`Time`}
              aria-labelledby={labelled ? `${id}-range` : undefined}
              className={cn(stretch && 'w-full')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIME_CHOICES.map((c) => (
                <SelectItem key={c} value={c}>
                  {t(TIME_LABELS[c])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {sorts.length > 0 && !stretch && (
          <SortSelect
            search={search}
            sorts={sorts}
            sortLabels={sortLabels}
            onChange={onChange}
            labelled={labelled}
          />
        )}
        {sorts.length > 0 && stretch && (
          <div className="flex flex-1">
            <SortSelect
              search={search}
              sorts={sorts}
              sortLabels={sortLabels}
              onChange={onChange}
              stretch
            />
          </div>
        )}
      </div>

      {customShown && (
        <CustomDays
          from={search.from}
          to={search.to}
          // Only the day that changed, on top of the latest search: a second pick made before
          // the first one's list loads keeps the first.
          onChange={(day) => onChange(() => ({ period: undefined, ...day }))}
        />
      )}
    </>
  )
}

function SortSelect({
  search,
  sorts,
  sortLabels,
  onChange,
  labelled = false,
  stretch = false,
}: {
  search: FilterSearch
  sorts: ReadonlyArray<ListSort>
  sortLabels: FiltersProps['sortLabels']
  onChange: (update: SearchUpdate) => void
  labelled?: boolean
  stretch?: boolean
}) {
  const id = useId()
  const { t } = useLingui()
  const label = (s: ListSort) => t(sortLabels?.[s] ?? SORT_LABELS[s])
  return (
    <div
      className={cn('flex items-center gap-spacing-20', stretch && 'w-full')}
    >
      {labelled && (
        <span id={id} className="text-type-ui-m text-text-secondary">
          {t`Sort by`}
        </span>
      )}
      <Select
        items={sorts.map((s) => ({
          value: s,
          label: label(s),
        }))}
        value={search.sort}
        onValueChange={(value) => onChange(() => ({ sort: value as ListSort }))}
      >
        <SelectTrigger
          aria-label={labelled ? undefined : t`Sort by`}
          aria-labelledby={labelled ? id : undefined}
          className={cn(stretch && 'w-full')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {sorts.map((s) => (
            <SelectItem key={s} value={s}>
              {label(s)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Cofacts began in 2016: no message is older, and no year typed so far is a real one. */
const FIRST_DAY = '2016-01-01'

/** Whether a day field's value can go into the URL: empty (cleared), or a full day since 2016. */
const usableDay = (day: string) =>
  day === '' || (/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= FIRST_DAY)

/**
 * The days of 自訂範圍, as on rumors-site: two date fields, 從 … 到 …. Not in Penpot.
 *
 * The fields keep what is being typed, and a day goes into the URL only once it is usable and
 * the range still runs forward (then both fields' days go, as one may have been held back).
 * Typing a year passes through 0002, 0020, 0202 before 2026; sent
 * as it goes, `to=0002-…` would come before `from`, and the schema would drop both days.
 */
function CustomDays({
  from,
  to,
  onChange,
}: {
  from?: string
  to?: string
  /** The days to change: `undefined` clears one. A day not named stays as the URL has it. */
  onChange: (days: { from?: string; to?: string }) => void
}) {
  const { t } = useLingui()
  const [typed, setTyped] = useState({ from: from ?? '', to: to ?? '' })
  // Follow the URL when it changes elsewhere (Back, a period chosen).
  const [shown, setShown] = useState({ from, to })
  if (shown.from !== from || shown.to !== to) {
    setShown({ from, to })
    setTyped({ from: from ?? '', to: to ?? '' })
  }

  const edit = (field: 'from' | 'to', value: string) => {
    const next = { ...typed, [field]: value }
    setTyped(next)
    if (!usableDay(value)) return
    if (next.from && next.to && next.from > next.to) return
    // The other field may hold a day that was held back while the range ran backward (from
    // typed after to, say). Now that the range runs forward, it goes along.
    const other = field === 'from' ? 'to' : 'from'
    const inUrl = (other === 'from' ? from : to) ?? ''
    onChange({
      [field]: value || undefined,
      ...(usableDay(next[other]) && next[other] !== inUrl
        ? { [other]: next[other] || undefined }
        : {}),
    })
  }

  return (
    <fieldset className="flex flex-wrap items-center gap-spacing-8">
      <legend className="sr-only">
        {t({ message: 'Custom', context: 'Time range dropdown' })}
      </legend>
      <label className="flex items-center gap-spacing-8 text-type-ui-m text-text-secondary">
        {t({ message: 'From', context: 'date range' })}
        <Input
          type="date"
          value={typed.from}
          min={FIRST_DAY}
          max={typed.to || undefined}
          onChange={(e) => edit('from', e.target.value)}
          className="w-auto"
        />
      </label>
      <label className="flex items-center gap-spacing-8 text-type-ui-m text-text-secondary">
        {t`to`}
        <Input
          type="date"
          value={typed.to}
          min={typed.from || FIRST_DAY}
          onChange={(e) => edit('to', e.target.value)}
          className="w-auto"
        />
      </label>
    </fieldset>
  )
}

/**
 * 格式, 篩選條件, 被認為 and 主題. `rows` is the desktop layout (a label before each row, lines
 * between them); `sections` is the mobile panel's (a heading above each).
 */
function BadgeFilters({
  value,
  statuses,
  groups: shownGroups,
  onChange,
  topics,
  loggedIn,
  layout,
}: {
  value: FilterSearch
  statuses: ReadonlyArray<ArticleStatus>
  groups: ReadonlyArray<BadgeGroup>
  onChange: (update: SearchUpdate) => void
  topics: ReadonlyArray<Topic>
  loggedIn: boolean
  layout: 'rows' | 'sections'
}) {
  const { t } = useLingui()
  const Group = layout === 'rows' ? FilterRow : FilterSection
  const loginRequired = (s: ArticleStatus) =>
    !loggedIn && LOGIN_ONLY_STATUSES.includes(s)
  const byGroup: Record<BadgeGroup, ReactElement> = {
    media: (
      <Group key="media" title={t`Format`}>
        {MEDIA_TYPES.map((m) => (
          <Badge
            key={m}
            pressed={value.media.includes(m)}
            onPressedChange={() =>
              onChange((v) => ({ media: toggle(v.media, m) }))
            }
          >
            {t(MEDIA_TYPE_LABELS[m])}
          </Badge>
        ))}
      </Group>
    ),
    status: (
      <Group key="status" title={t`Conditions`}>
        {statuses.map((s) => (
          <Badge
            key={s}
            pressed={value.status.includes(s) && !loginRequired(s)}
            disabled={loginRequired(s)}
            onPressedChange={() =>
              onChange((v) => ({ status: toggleStatus(v.status, s) }))
            }
          >
            {t(STATUS_LABELS[s])}
          </Badge>
        ))}
      </Group>
    ),
    replyType: (
      <Group key="replyType" title={t`Marked as`}>
        {REPLY_TYPE_OPTIONS.map((o) => (
          <Badge
            key={o.value}
            icon={
              <StatusIcon
                type={o.icon}
                className="size-spacing-16 md:size-spacing-16"
              />
            }
            pressed={value.replyType.includes(o.value)}
            onPressedChange={() =>
              onChange((v) => ({ replyType: toggle(v.replyType, o.value) }))
            }
          >
            {t(o.label)}
          </Badge>
        ))}
      </Group>
    ),
    topic:
      layout === 'rows' ? (
        <TopicRow
          key="topic"
          selected={value.topic}
          topics={topics}
          onChange={(update) => onChange((v) => ({ topic: update(v.topic) }))}
        />
      ) : (
        <FilterSection key="topic" title={t`Topic`} loose>
          {topics.map((topic) => (
            <Badge
              key={topic.id}
              pressed={value.topic.includes(topic.id)}
              onPressedChange={() =>
                onChange((v) => ({ topic: toggle(v.topic, topic.id) }))
              }
            >
              {topic.title}
            </Badge>
          ))}
        </FilterSection>
      ),
  }
  const groups = shownGroups.map((g) => byGroup[g])

  if (layout === 'sections') return <>{groups}</>
  return (
    <>
      {groups.flatMap((g, i) =>
        i === 0
          ? [g]
          : [<hr key={`line-${i}`} className="border-border-subtle" />, g],
      )}
    </>
  )
}

function FilterRow({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <div className="flex items-center gap-spacing-20">
      <span id={id} className="shrink-0 text-type-ui-m text-text-secondary">
        {title}
      </span>
      <div
        role="group"
        aria-labelledby={id}
        className="flex flex-wrap gap-spacing-8"
      >
        {children}
      </div>
    </div>
  )
}

function FilterSection({
  title,
  loose = false,
  children,
}: {
  title: string
  /** Penpot spaces the 主題 badges 12px apart, the other sections 8px. */
  loose?: boolean
  children: ReactNode
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-spacing-16 border-b border-border-subtle px-spacing-20 py-spacing-24">
      <h3 id={id} className="text-type-ui-m text-text-secondary">
        {title}
      </h3>
      <div
        role="group"
        aria-labelledby={id}
        className={cn(
          'flex flex-wrap gap-y-spacing-12',
          loose ? 'gap-x-spacing-12' : 'gap-x-spacing-8',
        )}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * Desktop 主題 (Penpot `選單展開示意`): a 主題 button that opens a panel of topic badges; the
 * chosen topics follow the button as pressed badges, which unselect on click.
 */
function TopicRow({
  selected,
  topics,
  onChange,
}: {
  selected: ReadonlyArray<string>
  topics: ReadonlyArray<Topic>
  onChange: (update: (chosen: Array<string>) => Array<string>) => void
}) {
  const { t } = useLingui()
  const titleOf = (id: string) => topics.find((topic) => topic.id === id)?.title
  return (
    <div className="flex flex-wrap items-center gap-spacing-8">
      <Popover>
        <PopoverTrigger
          disabled={!topics.length}
          className="mr-spacing-12 flex h-[36px] items-center gap-[6px] rounded-radius-5 border border-border-control bg-surface-base pr-[6px] pl-spacing-12 text-type-ui-m text-text-primary disabled:opacity-50"
        >
          {t`Topic`}
          <MaterialIcon
            name="keyboard_arrow_down"
            className="text-icon-default"
          />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label={t`Choose topics`}
          className="w-[min(810px,calc(100vw-2rem))] flex-row flex-wrap gap-x-spacing-20 gap-y-spacing-12 p-spacing-20"
        >
          {topics.map((topic) => (
            <Badge
              key={topic.id}
              pressed={selected.includes(topic.id)}
              onPressedChange={() =>
                onChange((chosen) => toggle(chosen, topic.id))
              }
            >
              {topic.title}
            </Badge>
          ))}
        </PopoverContent>
      </Popover>
      {selected.map((id) => {
        const title = titleOf(id) ?? id
        return (
          <Badge
            key={id}
            pressed
            aria-label={t`Remove the topic ${title}`}
            onPressedChange={() =>
              onChange((chosen) => chosen.filter((c) => c !== id))
            }
          >
            #{title}
          </Badge>
        )
      })}
    </div>
  )
}

/** Everything but 時間 and 排序 at its default: what 清除 leaves. */
const cleared = (search: FilterSearch): FilterSearch => ({
  ...search,
  status: articleListDefaults.status,
  replyType: articleListDefaults.replyType,
  media: articleListDefaults.media,
  topic: articleListDefaults.topic,
})

/**
 * The mobile panel (Penpot `Latest replies` › `filter=mobile`): 篩選 at the top with ✕, the
 * filters, and 清除 / 顯示 N 則結果 stuck to the bottom. A modal dialog: focus stays inside, Esc
 * and ✕ close it without applying, and focus returns to the 篩選 button (a11y guide).
 */
function MobileFilterPanel({
  search,
  statuses,
  groups,
  topics,
  loggedIn,
  onApply,
  onDraftChange,
  draftCount,
}: {
  search: FilterSearch
  statuses: ReadonlyArray<ArticleStatus>
  groups: ReadonlyArray<BadgeGroup>
  topics: ReadonlyArray<Topic>
  loggedIn: boolean
  onApply: (next: FilterSearch) => void
  onDraftChange: (draft: FilterSearch | null) => void
  draftCount: number | undefined
}) {
  const { t } = useLingui()
  const [draft, setDraft] = useState<FilterSearch | null>(null)
  // The route counts the draft for 顯示 N 則結果.
  useEffect(() => onDraftChange(draft), [draft, onDraftChange])
  // The statuses a visitor without a login cannot use are not applied, so they do not count.
  const chosen =
    search.status.filter((s) => loggedIn || !LOGIN_ONLY_STATUSES.includes(s))
      .length +
    search.replyType.length +
    search.media.length +
    search.topic.length

  return (
    <Dialog
      open={draft !== null}
      onOpenChange={(open) => setDraft(open ? search : null)}
    >
      <DialogPrimitive.Trigger
        render={
          // Not in Penpot: rumors-site's floating 篩選 button.
          <Button
            variant="secondary"
            iconStart="filter_list"
            className="fixed right-spacing-20 bottom-spacing-20 z-40 rounded-full shadow-btn-shadow md:hidden"
          >
            {chosen > 0 ? t`Filter (${chosen})` : t`Filter`}
          </Button>
        }
      />
      <DialogPortal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-overlay-scrim" />
        {/* Penpot FilterSheet: header surface-dark in both modes (surface-inverse flips to white in dark, designer's call), options surface-raised, footer surface-base. */}
        <DialogPrimitive.Popup
          aria-modal="true"
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(100dvh-7rem)] flex-col overflow-hidden rounded-t-radius-10 bg-surface-raised outline-none"
        >
          <div
            data-surface="dark"
            className="flex min-h-[48px] items-center justify-between gap-spacing-4 bg-surface-dark py-spacing-8 pr-spacing-8 pl-spacing-20 text-text-on-dark"
          >
            <DialogTitle className="text-type-heading-xs">{t`Filter`}</DialogTitle>
            <DialogClose
              aria-label={t`Close`}
              className="flex size-spacing-32 items-center justify-center rounded-radius-5 text-icon-on-dark"
            >
              <MaterialIcon name="close" />
            </DialogClose>
          </div>
          {draft && (
            // 68px under the last option, so it can scroll clear of the buttons (a11y guide).
            // tabIndex -1: Firefox makes a scrollable region a tab stop, which
            // drew a focus ring around the whole list; the badges inside are
            // already reachable, so keep the region out of the tab order.
            <div tabIndex={-1} className="flex-1 overflow-y-auto pb-[68px]">
              <BadgeFilters
                value={draft}
                statuses={statuses}
                groups={groups}
                onChange={(change) =>
                  setDraft((prev) => prev && { ...prev, ...change(prev) })
                }
                topics={topics}
                loggedIn={loggedIn}
                layout="sections"
              />
            </div>
          )}
          <div className="flex gap-spacing-12 border-t border-border-subtle bg-surface-base p-spacing-16">
            <Button
              variant="outline"
              className="w-[96px]"
              onClick={() => setDraft((prev) => prev && cleared(prev))}
            >
              {t`Clear`}
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                if (draft) onApply(draft)
                setDraft(null)
              }}
            >
              <span aria-live="polite">
                {draftCount === undefined ? (
                  t`Show results`
                ) : (
                  <Plural
                    value={draftCount}
                    one="Show # result"
                    other="Show # results"
                  />
                )}
              </span>
            </Button>
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}
