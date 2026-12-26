import { Link, createFileRoute } from '@tanstack/react-router'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'

import bustHoaxes from './-content/bustHoaxes'
import checkRumors from './-content/checkRumors'
import { IntroHero } from './-components/IntroHero'
import { QACard } from './-components/QACard'
import bustHoaxesImage from './-images/bust-hoaxes.webp'
import checkRumorsImage from './-images/check-rumors.webp'
import { getI18n } from '@/lib/i18n/i18n'
import { cn } from '@/lib/utils'

const PAGE_TITLE = msg`How to use Cofacts`

const TABS = [
  {
    tab: 'bust-hoaxes',
    label: msg({ context: 'Tutorial', message: "I'd Fact-check" }),
    image: bustHoaxesImage,
    articles: bustHoaxes,
    tone: 'accent',
  },
  {
    tab: 'check-rumors',
    label: msg({ context: 'Tutorial', message: "I'd Review" }),
    image: checkRumorsImage,
    articles: checkRumors,
    tone: 'info',
  },
] as const

type Tab = (typeof TABS)[number]['tab']

/**
 * /tutorial — 使用教學 (Penpot Guide how-1440). `?tab=bust-hoaxes|check-rumors` picks the
 * articles; anything else falls back to bust-hoaxes, as rumors-site does.
 */
export const Route = createFileRoute('/(guide)/tutorial')({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } =>
    TABS.some((t) => t.tab === search.tab) ? { tab: search.tab as Tab } : {},
  loader: async ({ context }) => {
    const i18n = await getI18n(context.locale)
    return { title: i18n._(PAGE_TITLE) }
  },
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: loaderData.title }] : [],
  }),
  component: TutorialPage,
})

function TutorialPage() {
  const { t } = useLingui()
  const { tab = 'bust-hoaxes' } = Route.useSearch()
  const current = TABS.find((item) => item.tab === tab) ?? TABS[0]

  return (
    <main>
      <IntroHero current="/tutorial">
        <nav
          aria-label={t`Tutorial categories`}
          className="flex gap-spacing-12"
        >
          {TABS.map((item) => {
            const active = item.tab === current.tab
            return (
              <Link
                key={item.tab}
                to="/tutorial"
                search={item.tab === 'bust-hoaxes' ? {} : { tab: item.tab }}
                // Match search exactly: by default `{}` counts as a subset of
                // any search, so 我想闢謠 would also get aria-current="page".
                activeOptions={{ exact: true }}
                aria-current={active ? 'page' : undefined}
                className="group flex w-[216px] max-w-[calc(50vw-22px)] flex-col items-center"
              >
                <img
                  src={item.image}
                  alt=""
                  className={cn(
                    'aspect-[216/280] w-full object-contain transition-[filter] duration-300 motion-reduce:transition-none',
                    !active && 'grayscale group-hover:grayscale-0',
                  )}
                />
                <span className="text-type-heading-xs text-text-on-dark">
                  {t(item.label)}
                </span>
              </Link>
            )
          })}
        </nav>
      </IntroHero>
      <div className="bg-surface-raised">
        <div className="mx-auto flex w-full max-w-[725px] flex-col gap-spacing-32 px-spacing-16 pt-spacing-32 pb-spacing-64">
          {current.articles.map((article, i) => (
            <QACard
              // A new tab is a new set of cards, all closed, as on rumors-site.
              key={`${current.tab}-${i}`}
              number={i + 1}
              tone={current.tone}
              article={article}
            />
          ))}
        </div>
      </div>
    </main>
  )
}
