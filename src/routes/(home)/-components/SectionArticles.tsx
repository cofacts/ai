import { useRef } from 'react'
import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import leftImg from '../-images/article-left.webp'
import rightImg from '../-images/article-right.webp'
import { SECTION_Y } from './layout'
import type { LandingArticles } from '../-articles.functions'
import { DisputedMessage } from '@/components/DisputedMessage'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * 大家都想知道 (rumors-site LandingPage/SectionArticles): the newest messages reported three times
 * or more, in a box that scrolls. Load More goes to 等你來答, also when the messages fail to load.
 */
export function SectionArticles({
  articles,
  isError,
  isRetrying,
  onRetry,
}: {
  /** Undefined while loading. */
  articles: LandingArticles | undefined
  isError: boolean
  isRetrying: boolean
  onRetry: () => void
}) {
  const { t } = useLingui()
  const headingRef = useRef<HTMLHeadingElement>(null)

  return (
    <section
      className={cn(
        SECTION_Y,
        'overflow-hidden bg-surface-base min-[960px]:bg-surface-accent-subtle min-[960px]:px-[30px]',
      )}
    >
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="mx-auto mb-spacing-24 text-center text-type-heading-m text-text-primary min-[960px]:text-type-heading-xl"
      >
        {t({ context: 'landing page', message: 'Everyone wants to know...' })}
      </h2>
      <div className="relative mx-auto h-[600px] w-full rounded-[8px] bg-surface-raised p-spacing-12 min-[960px]:px-[15px] min-[960px]:py-0 min-[1280px]:w-[80%] min-[1280px]:max-w-[1200px]">
        {/* 8px wider on each side, so the focus ring of a card isn't cut off. */}
        <div className="-mx-spacing-8 h-full overflow-auto px-spacing-8 py-[15px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {articles ? (
            <ul className="flex flex-col gap-spacing-12">
              {articles.items.map((item) => (
                <li key={item.id}>
                  <DisputedMessage
                    {...item}
                    now={articles.now}
                    href={`/article/${item.id}`}
                  />
                </li>
              ))}
            </ul>
          ) : isError ? (
            <div className="flex flex-col items-start gap-spacing-8">
              <p role="alert" className="text-type-body-m text-text-primary">
                {t`Could not load the messages.`}
              </p>
              <Button
                variant="outline"
                disabled={isRetrying}
                onClick={() => {
                  // The button goes away while the messages load, and would take the focus along.
                  headingRef.current?.focus({ preventScroll: true })
                  onRetry()
                }}
              >
                {t`Retry`}
              </Button>
            </div>
          ) : (
            <p role="status" className="text-type-body-m text-text-secondary">
              {t`Loading…`}
            </p>
          )}
          {(articles || isError) && (
            <div className="mt-spacing-24 flex justify-center">
              <Link
                to="/hoax-for-you"
                className={buttonVariants({ variant: 'outline', size: 'lg' })}
              >
                {t({ message: 'Load More', context: 'message list' })}
              </Link>
            </div>
          )}
        </div>
        {/* After the list, so they show in front of it, as on rumors-site. */}
        <img
          src={leftImg}
          alt=""
          width={372}
          height={430}
          loading="lazy"
          className="pointer-events-none absolute -bottom-[52px] -left-[38px] w-[206px] max-[959px]:hidden min-[1280px]:-bottom-[70px] min-[1280px]:-left-[126px] min-[1280px]:w-[260px]"
        />
        <img
          src={rightImg}
          alt=""
          width={322}
          height={268}
          loading="lazy"
          className="pointer-events-none absolute -top-[98px] -right-[21px] w-[178px] max-[959px]:hidden min-[1280px]:-top-[84px] min-[1280px]:-right-[112px] min-[1280px]:w-[225px]"
        />
      </div>
    </section>
  )
}
