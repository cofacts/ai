import { useLingui } from '@lingui/react/macro'

import styles from '../-home.module.css'
import how1FlashImg from '../-images/section-how-1-flash.webp'
import how1Img from '../-images/section-how-1.webp'
import how2Img from '../-images/section-how-2.webp'

const TITLE =
  'text-center text-type-heading-m text-text-primary min-[960px]:text-type-heading-xl'
const SMALL_TITLE =
  'mx-auto mb-spacing-12 max-w-[510px] text-center text-type-heading-s text-text-primary min-[960px]:mb-spacing-20 min-[960px]:text-type-heading-m'
const CONTENT =
  'mx-auto max-w-[510px] text-type-body-m font-normal text-text-primary not-last:mb-spacing-32 min-[960px]:text-type-body-l'

/** 要怎麼判斷真假 and 你幫我，我幫你 (rumors-site LandingPage/SectionHow). */
export function SectionHow() {
  const { t } = useLingui()
  return (
    // 12/30（試）：深色底會吃掉插圖的黑色描邊，改回淺色底。和上一區「大家都想知道」交錯：
    // 手機淺黃（上一區白），桌機白（上一區淺黃）。
    <section className="bg-surface-accent-subtle py-spacing-64 min-[960px]:bg-surface-base min-[960px]:px-spacing-24 min-[960px]:py-spacing-120">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center">
        <h2
          className={`${TITLE} order-2 my-spacing-8 mb-spacing-24 w-full min-[960px]:order-none min-[960px]:mt-0 min-[960px]:mb-[40px]`}
        >
          {t({
            context: 'landing page',
            message: 'How do we determine truth?',
          })}
        </h2>
        <div className="relative order-1 mx-auto w-full max-w-[400px] pt-spacing-12 min-[960px]:order-none min-[960px]:w-1/2 min-[960px]:max-w-none min-[960px]:pt-[65px]">
          {/* 70% of the column: the pictures are smaller than rumors-site's. */}
          <div className="relative mx-auto w-[70%]">
            <img
              src={how1FlashImg}
              alt=""
              width={812}
              height={576}
              loading="lazy"
              className={`absolute w-full ${styles.flashing}`}
            />
            <img
              src={how1Img}
              alt=""
              width={812}
              height={576}
              loading="lazy"
              className="w-full"
            />
          </div>
        </div>
        <div className="order-2 w-full px-[30px] min-[960px]:order-none min-[960px]:w-1/2 min-[960px]:px-[40px]">
          <h3 className={SMALL_TITLE}>
            {t({
              context: 'landing page',
              message: 'Crowdsourced and Diverse',
            })}
          </h3>
          <p className={CONTENT}>
            {t({
              context: 'landing page',
              message:
                'The fact checking replies are written from other contributors, Cofacts helps you see the diversity of the fact checking process.',
            })}
          </p>
          <h3 className={SMALL_TITLE}>
            {t({
              context: 'landing page',
              message: 'Everybody can fact-check the fact checkers',
            })}
          </h3>
          <p className={CONTENT}>
            {t({
              context: 'landing page',
              message:
                "We believe there is no omniscient judge. We feel that only through individuals working together can we determine truth. You can review the others' viewpoints and share your perspective on the Cofacts platform.",
            })}
          </p>
        </div>
        <div className="order-3 w-full px-[30px] min-[960px]:order-none min-[960px]:w-1/2 min-[960px]:px-[40px]">
          <h2 className={`${SMALL_TITLE} mt-[22px] min-[960px]:mt-[40px]`}>
            {t({
              context: 'landing page',
              message: 'A Community of Mutual Support',
            })}
          </h2>
          <p className={CONTENT}>
            {t({
              context: 'landing page',
              message:
                "Cofacts is building a community where everyone plays a part in fact-checking. You can make a difference in others' lives through your contributions to the fact-checking repository.",
            })}
          </p>
        </div>
        <div className="order-2 mx-auto w-full max-w-[400px] pt-[65px] min-[960px]:order-none min-[960px]:w-1/2 min-[960px]:max-w-none">
          <img
            src={how2Img}
            alt=""
            width={563}
            height={391}
            loading="lazy"
            className="mx-auto w-[70%]"
          />
        </div>
      </div>
    </section>
  )
}
