import { Trans, useLingui } from '@lingui/react/macro'

import styles from '../-home.module.css'
import statsImg from '../-images/stats.webp'
import { useInView } from './useInView'
import { cn } from '@/lib/utils'

/**
 * 闢謠戰士的日常 (rumors-site LandingPage/Stats). The figures are rumors-site's, written into the
 * sentences, and display-sized (64 / 96px), beyond any typography token.
 */
export function Stats() {
  const { t } = useLingui()
  const [ref, inView] = useInView<HTMLDivElement>(0.5)
  const count = (value: string) => (
    <span className="block w-full text-center text-[64px] leading-[1.3] font-medium text-status-incorrect min-[960px]:text-[96px] min-[960px]:leading-[1.67]">
      {value}
    </span>
  )
  const newMessageCount = count('250')
  const userForwardingCount = count('210')
  const editorCount = count('12')
  const meetupFrequency = count('2')
  const gathering = (
    <a
      href="https://cofacts.kktix.cc/"
      target="_blank"
      rel="noopener noreferrer"
      className="text-text-link underline"
    >
      {t`a gathering of editors.`}
    </a>
  )
  const item =
    'relative w-1/2 p-spacing-20 text-center text-type-body-s font-normal text-text-primary min-[960px]:w-1/4 min-[960px]:px-[27px] min-[960px]:py-0 min-[960px]:text-type-heading-m'

  return (
    <section className="bg-surface-base pt-[50px] pb-[60px] min-[1280px]:pt-[70px] min-[1280px]:pb-[90px]">
      <div className="mb-[35px] flex flex-col items-center min-[960px]:mb-[60px]">
        <div className="mb-spacing-20 text-center text-text-primary min-[960px]:-mb-[100px] min-[960px]:[:lang(en)_&]:max-w-[500px]">
          <h2 className="mt-spacing-24 mb-spacing-24 text-type-heading-m min-[960px]:mt-[48px] min-[960px]:mb-[45px] min-[960px]:text-type-heading-xl">
            {t({
              context: 'landing page',
              message: 'Fact Checker Daily Statistics',
            })}
          </h2>
          <p className="mb-spacing-24 text-type-heading-s font-normal min-[960px]:mb-[45px] min-[960px]:text-type-heading-l">
            {t({
              context: 'landing page',
              message: "Check out what we've been able to accomplish together.",
            })}
          </p>
        </div>
        <div ref={ref}>
          <img
            src={statsImg}
            alt=""
            width={1205}
            height={220}
            loading="lazy"
            className={cn(
              'w-full min-[1280px]:w-auto',
              styles.slideFromLeft,
              styles.short,
              inView && styles.inView,
            )}
          />
        </div>
      </div>
      <ul className="mx-auto flex max-w-[400px] flex-wrap min-[960px]:max-w-[1134px]">
        <li className={item}>
          <Trans>
            About {newMessageCount} new messages entering our database each
            week.
          </Trans>
        </li>
        <li className={item}>
          <Trans>
            About {userForwardingCount} people forwarding new messages to our
            database each week.
          </Trans>
        </li>
        <li className={item}>
          <Trans>
            But less than {editorCount} active editors can help us respond each
            week.
          </Trans>
        </li>
        <li className={item}>
          <Trans>
            Every {meetupFrequency} months we hold {gathering}
          </Trans>
        </li>
      </ul>
    </section>
  )
}
