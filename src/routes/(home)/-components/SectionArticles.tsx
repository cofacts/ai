import { useQuery } from '@tanstack/react-query'
import { useLingui } from '@lingui/react/macro'

import { landingArticlesQuery } from '../-articles.functions'
import leftImg from '../-images/article-left.webp'
import rightImg from '../-images/article-right.webp'
import { DisputedMessage } from '@/components/DisputedMessage'
import { NAV_LINKS } from '@/components/SiteNav'
import { buttonVariants } from '@/components/ui/button'

/**
 * 大家都想知道 (rumors-site LandingPage/SectionArticles): the newest messages reported three times
 * or more, in a box that scrolls. Like rumors-site it loads them in the browser (`ssr: false`
 * there), so the home page still renders when rumors-api is slow. Load More goes to 等你來答.
 */
export function SectionArticles() {
  const { t } = useLingui()
  const { data, isPending, isError } = useQuery(landingArticlesQuery)

  return (
    <section className="overflow-hidden bg-surface-base min-[960px]:bg-surface-accent-subtle min-[960px]:px-[30px] min-[960px]:py-[60px]">
      <h2 className="mx-auto mt-spacing-16 mb-spacing-4 text-center text-type-heading-m text-text-primary min-[960px]:mb-[26px] min-[960px]:w-[80%] min-[960px]:max-w-[1200px] min-[960px]:text-left min-[960px]:text-type-heading-xl min-[960px]:max-[1280px]:w-full min-[960px]:max-[1280px]:pl-[40px]">
        {t({ context: 'landing page', message: 'Everyone wants to know...' })}
      </h2>
      <div className="relative mx-auto h-[600px] w-full rounded-[8px] bg-surface-base p-spacing-12 min-[960px]:px-[15px] min-[960px]:py-0 min-[1280px]:w-[80%] min-[1280px]:max-w-[1200px]">
        <img
          src={leftImg}
          alt=""
          className="absolute -bottom-[75px] -left-[55px] w-[295px] max-[959px]:hidden min-[1280px]:-bottom-[100px] min-[1280px]:-left-[180px] min-[1280px]:w-auto"
        />
        <img
          src={rightImg}
          alt=""
          className="absolute -top-[140px] -right-[30px] w-[255px] max-[959px]:hidden min-[1280px]:-top-[120px] min-[1280px]:-right-[160px] min-[1280px]:w-auto"
        />
        <div className="relative h-full overflow-auto py-[15px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {isPending ? (
            <p role="status" className="text-type-body-m text-text-secondary">
              {t`Loading…`}
            </p>
          ) : isError ? (
            <p role="alert" className="text-type-body-m text-status-incorrect">
              {t`Could not load the messages.`}
            </p>
          ) : (
            <>
              <ul className="flex flex-col gap-spacing-12">
                {data.items.map((item) => (
                  <li key={item.id}>
                    <DisputedMessage
                      {...item}
                      now={data.now}
                      href={`/article/${item.id}`}
                    />
                  </li>
                ))}
              </ul>
              <div className="mt-spacing-24 flex justify-center">
                <a
                  href={NAV_LINKS.hoaxForYou.href}
                  className={buttonVariants({ variant: 'outline', size: 'lg' })}
                >
                  {t({ message: 'Load More', context: 'message list' })}
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
