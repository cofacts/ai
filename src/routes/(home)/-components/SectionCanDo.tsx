import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import lineQrcodeImg from '../-images/line-qrcode.webp'
import { NAV_LINKS } from '@/components/SiteNav'
import { textFieldFocusClassName } from '@/components/ui/input'
import { useLocale } from '@/lib/i18n/useLocale'
import { MAX_KEYWORD_LENGTH } from '@/lib/search-params'
import { cn } from '@/lib/utils'

// rumors-site constants/searchKeywords.js: the suggestions under the box, zh-TW on the zh-TW
// host and English elsewhere.
const KEYWORDS_ZH = ['武漢肺炎', '輕鬆賺錢', '抗癌']
const KEYWORDS_EN = ['COVID-19', 'Donald Trump', 'China']

const CARD =
  'flex w-full max-w-[330px] shrink-0 flex-col items-center rounded-[8px] min-[960px]:w-[calc(50%-30px)] min-[960px]:max-w-[460px] min-[1280px]:max-w-[480px]'
const CARD_TEXT =
  'text-type-heading-m font-normal whitespace-pre-line min-[960px]:text-type-heading-l'
const PILL =
  'mt-spacing-16 h-[40px] w-[165px] rounded-full border-[3px] border-current text-type-heading-s font-normal min-[960px]:mt-auto min-[960px]:h-auto min-[960px]:w-[230px] min-[960px]:py-spacing-8 min-[960px]:text-type-heading-m'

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
      className="bg-surface-dark px-[22px] py-[22px] text-text-on-dark min-[960px]:px-spacing-24 min-[960px]:pt-[45px] min-[960px]:pb-[68px]"
    >
      <h2 className="mx-auto mb-[19px] max-w-[1050px] text-center text-type-heading-l min-[960px]:mb-[21px] min-[960px]:pl-spacing-20 min-[960px]:text-left min-[960px]:text-type-heading-xl">
        {t({ context: 'landing page', message: 'Give it a try:' })}
      </h2>
      <div className="mx-auto flex max-w-[1050px] flex-col items-center min-[960px]:flex-row min-[960px]:items-stretch min-[960px]:justify-between">
        {/* A GET form, so it works before hydration. It goes where the nav's search goes,
            with rumors-site's type=messages. */}
        <form
          role="search"
          action={NAV_LINKS.search.href}
          className={cn(
            CARD,
            'bg-surface-accent px-[15px] pt-spacing-12 pb-[18px] text-text-on-accent min-[960px]:px-[22px] min-[960px]:pt-spacing-32 min-[960px]:pb-[40px] min-[1280px]:px-spacing-32',
          )}
        >
          <label
            htmlFor="landing-search"
            className={cn(CARD_TEXT, 'self-center min-[960px]:self-start')}
          >
            {t({
              context: 'landing page',
              message: 'Paste a suspicious text message below',
            })}
          </label>
          <input type="hidden" name="type" value="messages" />
          <div className="relative mt-[10px] w-full rounded-[8px] bg-surface-base p-spacing-8 min-[960px]:p-spacing-12">
            <textarea
              ref={textRef}
              id="landing-search"
              name="q"
              rows={4}
              // The search is a GET, so a longer text would make too long a URL; /search has the same limit.
              maxLength={MAX_KEYWORD_LENGTH}
              className={cn(
                textFieldFocusClassName,
                'mb-spacing-4 w-full resize-none rounded-radius-5 bg-transparent text-type-heading-s font-normal text-text-primary min-[960px]:text-type-heading-m',
              )}
            />
            {/* 8px larger on every side, so the scrolling row doesn't cut off a focus ring. */}
            <ul
              ref={rowRef}
              onScroll={updateFade}
              className="-m-spacing-8 flex scroll-px-spacing-8 scroll-pr-[66px] gap-[6px] overflow-auto p-spacing-8"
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
                    className="rounded-full border-2 border-border-subtle px-[18px] pt-[2px] pb-spacing-4 text-type-heading-s font-normal whitespace-nowrap text-text-secondary min-[960px]:text-type-heading-m"
                  >
                    {keyword}
                  </button>
                </li>
              ))}
            </ul>
            {hasMore && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-spacing-8 h-[50px] w-[66px] bg-linear-to-l from-surface-base from-27% to-transparent min-[960px]:bottom-spacing-12"
              />
            )}
          </div>
          <button type="submit" className={PILL}>
            {t({ context: 'landing page', message: 'Search' })}
          </button>
        </form>
        <p
          className={cn(
            CARD_TEXT,
            'my-spacing-12 self-center min-[960px]:my-0',
          )}
        >
          {t({ context: 'landing page', message: 'or' })}
        </p>
        <div
          className={cn(
            CARD,
            'bg-surface-line px-[15px] pt-[17px] pb-[18px] text-text-on-line min-[960px]:px-[26px] min-[960px]:pt-spacing-24 min-[960px]:pb-[40px] min-[1280px]:px-[38px]',
          )}
        >
          <div className="flex w-full items-center justify-between">
            <img
              src={lineQrcodeImg}
              alt={t`LINE QR code of Cofacts`}
              width={172}
              height={172}
              loading="lazy"
              className="mr-[10px] w-[124px] min-[960px]:w-[172px]"
            />
            <h3 className={CARD_TEXT}>
              {t({
                context: 'landing page',
                message: 'Send hoax message to Cofacts via the LINE app',
              })}
            </h3>
          </div>
          <p className="my-spacing-16 text-type-body-s min-[960px]:my-spacing-32 min-[960px]:px-[14px] min-[960px]:text-type-body-l">
            {t`Search by ID “@cofacts” or scan the QR Code above to follow Cofacts LINE account. Forward suspicious text to it, the chatbot will help you check the credibility of the text!`}
          </p>
          <Link
            to="/tutorial"
            search={{ tab: 'check-rumors' }}
            className={cn(PILL, 'flex items-center justify-center')}
          >
            {t`Tutorial`}
          </Link>
        </div>
      </div>
    </section>
  )
}
