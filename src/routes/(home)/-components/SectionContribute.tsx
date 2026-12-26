import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import styles from '../-home.module.css'
import bgImg from '../-images/contribute-bg.webp'
import { useInView } from './useInView'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const DEVELOPER_HOMEPAGE = 'https://hackmd.io/s/r1nfwTrgM'

/** 闢謠者聯盟正在對你招手 (rumors-site LandingPage/SectionContribute): the picture rises into place. */
export function SectionContribute() {
  const { t } = useLingui()
  const [ref, inView] = useInView<HTMLDivElement>(0.5)
  const action = cn(
    buttonVariants({ variant: 'primary', size: 'lg' }),
    // Unlike the site's other buttons these wrap, as on rumors-site: the English labels are long.
    'shrink rounded-full py-spacing-8 text-center text-type-body-s whitespace-normal min-[960px]:py-spacing-12 min-[960px]:text-type-heading-m min-[960px]:font-normal',
  )
  return (
    <section>
      <div
        ref={ref}
        className="overflow-hidden bg-status-incorrect text-text-on-status"
      >
        <h2 className="mt-spacing-24 mb-[-11%] text-center text-type-heading-m whitespace-pre-line min-[960px]:mt-[48px] min-[960px]:mb-[-12%] min-[960px]:text-type-heading-xl">
          {t({
            context: 'landing page',
            message: 'We need your help! Join us today!',
          })}
        </h2>
        <img
          src={bgImg}
          alt=""
          width={1443}
          height={582}
          loading="lazy"
          className={cn(
            'w-full align-bottom',
            styles.rise,
            inView && styles.inView,
          )}
        />
      </div>
      <div
        data-surface="dark"
        className="bg-surface-dark p-[30px] text-text-on-dark min-[960px]:px-0 min-[960px]:py-[80px]"
      >
        <p className="mx-auto mb-spacing-20 max-w-[320px] text-left text-type-body-s min-[960px]:mb-[80px] min-[960px]:max-w-[900px] min-[960px]:text-center min-[960px]:text-type-heading-m min-[960px]:font-normal min-[960px]:whitespace-pre-line">
          {t`Cofacts needs all of you to help our current program to be more efficient and complete. This collaborate program cannot be completed by a small community, we need everyone to contribute, write codes, bust hoaxes and research. Self-motivated researching and responding is the way to transcend this program into something great.`}
        </p>
        <div className="mx-auto flex max-w-[280px] flex-col gap-[10px] min-[960px]:max-w-none min-[960px]:flex-row min-[960px]:items-center min-[960px]:justify-center min-[960px]:gap-spacing-20">
          <Link
            to="/tutorial"
            search={{ tab: 'check-rumors' }}
            className={action}
          >
            {t`I want to learn how to use Cofacts`}
          </Link>
          <Link
            to="/tutorial"
            search={{ tab: 'bust-hoaxes' }}
            className={action}
          >
            {t`I can help bust hoaxes`}
          </Link>
          <a
            href={DEVELOPER_HOMEPAGE}
            target="_blank"
            rel="noopener noreferrer"
            className={action}
          >
            {t`I can help with coding`}
          </a>
        </div>
      </div>
    </section>
  )
}
