import { Link } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'

import styles from '../-home.module.css'
import leftImg from '../-images/join-left.webp'
import rightImg from '../-images/join-right.webp'
import { useInView } from './useInView'
import { cn } from '@/lib/utils'

/** 想成為闢謠戰士嗎 (rumors-site LandingPage/SectionJoin): the pictures slide in once in view. */
export function SectionJoin() {
  const { t } = useLingui()
  const [ref, inView] = useInView<HTMLElement>(0.33)
  const picture =
    'h-[170px] w-auto max-w-none min-[960px]:h-[360px] min-[1280px]:h-auto'
  return (
    <section
      ref={ref}
      className="flex w-full flex-wrap items-center justify-center overflow-hidden bg-status-incorrect text-text-on-status min-[960px]:flex-nowrap min-[960px]:px-[40px] min-[960px]:py-[60px] min-[960px]:max-[1280px]:items-end"
    >
      <div
        className={cn(
          '-order-1 mt-[30px] min-[960px]:order-none min-[960px]:mt-0 min-[960px]:max-[1280px]:-mb-[43px]',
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
      <div className="flex w-full shrink-0 flex-col items-center px-[30px] pb-[30px] text-center min-[960px]:w-auto min-[960px]:max-w-[600px] min-[960px]:px-0 min-[960px]:pb-0 min-[1280px]:items-start min-[1280px]:pr-[14px] min-[960px]:max-[1280px]:mr-[-200px] min-[960px]:max-[1280px]:ml-[-240px] min-[960px]:max-[1280px]:w-[956px] min-[960px]:max-[1280px]:max-w-none min-[1280px]:pl-[60px] min-[1280px]:text-left">
        <h2 className="mt-spacing-24 mb-[46px] text-type-heading-m min-[960px]:mt-[48px] min-[960px]:mb-[67px] min-[960px]:text-type-heading-xl min-[1280px]:mb-[45px]">
          {t({
            context: 'landing page',
            message: 'Do you want to join us in fighting disinformation?',
          })}
        </h2>
        <p className="mb-[42px] text-type-heading-s font-normal whitespace-pre-line min-[960px]:mb-[84px] min-[960px]:text-type-heading-l min-[960px]:max-[1280px]:whitespace-normal min-[1280px]:mb-[36px]">
          {t({
            context: 'landing page',
            message: 'Join us today. The world needs YOUR help!',
          })}
        </p>
        <p className="mb-[28px] max-w-[300px] text-type-body-s font-normal min-[960px]:mb-[60px] min-[960px]:max-w-[400px] min-[960px]:text-type-heading-m min-[1280px]:mb-[46px] min-[1280px]:max-w-none">
          {t({
            context: 'landing page',
            message:
              "It doesn't matter whether you've been unhappy with how previous fact checks were written, found a hoax that hasn't been busted, or are just full of a sense of justice and a desire for truth, YOU could be the next misinformation-busting warrior!",
          })}
        </p>
        <Link
          to="/tutorial"
          search={{ tab: 'bust-hoaxes' }}
          className="inline-flex rounded-full border-[3px] border-current px-[40px] py-spacing-8 text-type-heading-s font-normal min-[960px]:text-type-heading-l"
        >
          {t({ context: 'landing page', message: 'Count me in!' })}
        </Link>
      </div>
      <div
        className={cn(
          '-order-1 mt-[30px] min-[960px]:order-none min-[960px]:mt-0 min-[960px]:max-[1280px]:-mb-[43px]',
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
