import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import lineQrcodeImg from '../-images/line-qrcode.webp'
import { SECTION_Y } from './layout'
import { NAV_LINKS } from '@/components/SiteNav'
import { Button, buttonVariants } from '@/components/ui/button'
import { textFieldFocusClassName } from '@/components/ui/input'
import { useLocale } from '@/lib/i18n/useLocale'
import { MAX_KEYWORD_LENGTH } from '@/lib/search-params'
import { cn } from '@/lib/utils'

// rumors-site constants/searchKeywords.js: the suggestions under the box, zh-TW on the zh-TW
// host and English elsewhere.
const KEYWORDS_ZH = ['武漢肺炎', '輕鬆賺錢', '抗癌']
const KEYWORDS_EN = ['COVID-19', 'Donald Trump', 'China']

// The two cards share the width of the 大家都想知道 list below (SectionArticles).
const WIDTH = 'mx-auto w-full max-w-[1200px] min-[1280px]:w-[80%]'
const CARD =
  'flex w-full flex-1 flex-col gap-spacing-16 rounded-radius-10 border border-border-on-dark p-spacing-24 min-[960px]:p-spacing-32'
const CARD_TITLE =
  'text-type-heading-s text-text-on-dark min-[960px]:text-type-heading-m'

/** 你可以這麼做 (rumors-site LandingPage/SectionCanDo and InputBox). */
export function SectionCanDo() {
  const { t } = useLingui()
  const locale = useLocale()
  // Uncontrolled: the browser keeps what was typed before hydration, which React state would miss.
  const textRef = useRef<HTMLTextAreaElement>(null)
  const addKeyword = (keyword: string) => {
    const field = textRef.current
    if (!field) return
    field.value = field.value ? `${field.value} ${keyword}` : keyword
  }
  const keywords = locale === 'zh-TW' ? KEYWORDS_ZH : KEYWORDS_EN
  // The fade at the end of the suggestions, shown while there are more to scroll to.
  const rowRef = useRef<HTMLUListElement>(null)
  const [hasMore, setHasMore] = useState(false)
  const updateFade = () => {
    const row = rowRef.current
    if (row) setHasMore(row.scrollLeft + row.clientWidth < row.scrollWidth - 1)
  }
  // The row and its buttons change size with the window and when the web font arrives.
  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const observer = new ResizeObserver(updateFade)
    for (const element of [row, ...row.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [keywords])

  return (
    <section
      data-surface="dark"
      className={cn(
        SECTION_Y,
        'bg-surface-dark px-spacing-16 text-text-on-dark min-[960px]:px-[30px]',
      )}
    >
      <h2
        className={cn(
          WIDTH,
          'mb-spacing-16 text-center text-type-heading-m min-[960px]:mb-spacing-24 min-[960px]:text-type-heading-xl',
        )}
      >
        {t({ context: 'landing page', message: 'Give it a try:' })}
      </h2>
      <div
        className={cn(
          WIDTH,
          'flex flex-col items-stretch gap-spacing-12 min-[960px]:flex-row min-[960px]:gap-spacing-24',
        )}
      >
        {/* A GET form, so it works before hydration. It goes where the nav's search goes,
            with rumors-site's type=messages. */}
        <form role="search" action={NAV_LINKS.search.href} className={CARD}>
          <label htmlFor="landing-search" className={CARD_TITLE}>
            {t({
              context: 'landing page',
              message: 'Paste a suspicious text message below',
            })}
          </label>
          <input type="hidden" name="type" value="messages" />
          <div className="relative w-full rounded-radius-5 bg-surface-base p-spacing-8 min-[960px]:p-spacing-12">
            <textarea
              ref={textRef}
              id="landing-search"
              name="q"
              rows={4}
              // The search is a GET, so a longer text would make too long a URL; /search has the same limit.
              maxLength={MAX_KEYWORD_LENGTH}
              className={cn(
                textFieldFocusClassName,
                'mb-spacing-4 w-full resize-none rounded-radius-5 bg-transparent text-type-body-l text-text-primary',
              )}
            />
            {/* 8px larger on every side, so the scrolling row doesn't cut off a focus ring. */}
            <ul
              ref={rowRef}
              onScroll={updateFade}
              className="-m-spacing-8 flex scroll-px-spacing-8 scroll-pr-[66px] gap-spacing-8 overflow-auto p-spacing-8"
            >
              {keywords.map((keyword) => (
                <li key={keyword}>
                  <button
                    type="button"
                    onClick={() => addKeyword(keyword)}
                    // Browsers leave a half-visible button where it is when Tab reaches it.
                    onFocus={(event) =>
                      event.currentTarget.scrollIntoView({
                        block: 'nearest',
                        inline: 'nearest',
                      })
                    }
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'sm',
                    })}
                  >
                    {keyword}
                  </button>
                </li>
              ))}
            </ul>
            {hasMore && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-spacing-8 h-[44px] w-[66px] bg-linear-to-l from-surface-base from-27% to-transparent min-[960px]:bottom-spacing-12"
              />
            )}
          </div>
          <Button type="submit" size="lg" className="mt-auto w-full">
            {t({ context: 'landing page', message: 'Search' })}
          </Button>
        </form>
        <p className="self-center text-type-heading-s">
          {t({ context: 'landing page', message: 'or' })}
        </p>
        <div className={CARD}>
          <div className="flex items-center gap-spacing-16 min-[960px]:gap-spacing-24">
            {/* The QR code carries the LINE logo; white behind it so it scans on the dark card. */}
            <img
              src={lineQrcodeImg}
              alt={t`LINE QR code of Cofacts`}
              width={172}
              height={172}
              loading="lazy"
              className="w-[112px] shrink-0 rounded-radius-5 bg-surface-base p-spacing-4 min-[960px]:w-[148px]"
            />
            <h3 className={cn(CARD_TITLE, 'min-[960px]:whitespace-pre-line')}>
              {t({
                context: 'landing page',
                message: 'Send hoax message to Cofacts via the LINE app',
              })}
            </h3>
          </div>
          <p className="text-type-body-s text-text-on-dark">
            {t`Search by ID “@cofacts” or scan the QR Code above to follow Cofacts LINE account. Forward suspicious text to it, the chatbot will help you check the credibility of the text!`}
          </p>
          <Link
            to="/tutorial"
            search={{ tab: 'check-rumors' }}
            className={cn(
              buttonVariants({ variant: 'on-dark', size: 'lg' }),
              'mt-auto w-full',
            )}
          >
            {t`Tutorial`}
          </Link>
        </div>
      </div>
    </section>
  )
}
