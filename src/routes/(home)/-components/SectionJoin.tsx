import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import styles from '../-home.module.css'
import leftImg from '../-images/join-left.webp'
import rightImg from '../-images/join-right.webp'
import { useInView } from './useInView'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** 想成為闢謠戰士嗎 (rumors-site LandingPage/SectionJoin): the pictures slide in once in view. */
export function SectionJoin() {
  const { t } = useLingui()
  const [ref, inView] = useInView<HTMLElement>(0.33)
  const picture =
    'h-[170px] w-auto max-w-none min-[960px]:h-[260px] min-[1280px]:h-[340px]'
  return (
    <section
      ref={ref}
      className="flex w-full flex-wrap items-center justify-center gap-x-spacing-16 overflow-hidden bg-surface-accent-subtle text-text-primary min-[960px]:flex-nowrap min-[960px]:gap-spacing-32 min-[960px]:px-[40px] min-[960px]:py-spacing-120"
    >
      <div
        className={cn(
          // Both pictures take the same width, so the text stays in the middle of the page.
          '-order-1 mt-[30px] shrink-0 min-[960px]:order-none min-[960px]:mt-0 min-[960px]:flex min-[960px]:flex-1 min-[960px]:justify-end',
          styles.slideFromLeft,
          inView && styles.inView,
        )}
      >
        <img
          src={leftImg}
          alt=""
          width={470}
          height={520}
          loading="lazy"
          className={picture}
        />
      </div>
      <div className="flex w-full flex-col items-center px-[30px] pb-[30px] text-center min-[960px]:w-[440px] min-[960px]:shrink-0 min-[960px]:px-0 min-[960px]:pb-0 min-[1280px]:w-[560px]">
        <h2 className="mt-spacing-24 mb-spacing-24 text-type-heading-m min-[960px]:mt-0 min-[960px]:mb-spacing-32 min-[960px]:text-type-heading-xl">
          {t({
            context: 'landing page',
            message: 'Do you want to join us in fighting disinformation?',
          })}
        </h2>
        <p className="mb-spacing-24 text-type-heading-s font-normal whitespace-pre-line min-[960px]:mb-spacing-32 min-[960px]:text-type-heading-l">
          {t({
            context: 'landing page',
            message: 'Join us today. The world needs YOUR help!',
          })}
        </p>
        <p className="mb-spacing-32 max-w-[300px] text-type-body-s font-normal min-[960px]:max-w-none min-[960px]:text-type-body-l">
          {t({
            context: 'landing page',
            message:
              "It doesn't matter whether you've been unhappy with how previous fact checks were written, found a hoax that hasn't been busted, or are just full of a sense of justice and a desire for truth, YOU could be the next misinformation-busting warrior!",
          })}
        </p>
        <Link
          to="/tutorial"
          search={{ tab: 'bust-hoaxes' }}
          className={cn(
            buttonVariants({ variant: 'primary', size: 'lg' }),
            'min-h-[56px] px-spacing-32 text-type-heading-s',
          )}
        >
          {t({ context: 'landing page', message: 'Count me in!' })}
        </Link>
      </div>
      <div
        className={cn(
          '-order-1 mt-[30px] shrink-0 min-[960px]:order-none min-[960px]:mt-0 min-[960px]:flex min-[960px]:flex-1 min-[960px]:justify-start',
          styles.slideFromRight,
          inView && styles.inView,
        )}
      >
        <img
          src={rightImg}
          alt=""
          width={360}
          height={535}
          loading="lazy"
          className={picture}
        />
      </div>
    </section>
  )
}
