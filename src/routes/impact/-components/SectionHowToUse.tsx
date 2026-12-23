import { useLingui } from '@lingui/react/macro'

import howToUse1Img from '../-images/how-to-use-1.webp'
import howToUse2Img from '../-images/how-to-use-2.webp'
import howToUse3Img from '../-images/how-to-use-3.webp'
import plane1Img from '../-images/plane-1.webp'
import plane2Img from '../-images/plane-2.webp'
import { ActionLink } from './ActionLink'
import { SectionTitle } from './SectionTitle'
import type { Picture } from '../-content'

function HowToUseItem({ image, text }: { image: Picture; text: string }) {
  return (
    <li className="relative flex min-h-[70px] w-full flex-row-reverse items-center justify-between rounded-[10px] bg-(--impact-yellow-card) max-[600px]:[:lang(en)_&]:min-h-[140px] max-[600px]:[:lang(ja)_&]:min-h-[140px] min-[960px]:h-[280px] min-[960px]:w-[290px] min-[960px]:flex-col">
      <p className="-ml-spacing-20 mr-spacing-8 flex w-full items-center justify-center px-spacing-12 text-center text-type-heading-s whitespace-pre-line text-(--impact-ink) min-[600px]:-ml-[30px] min-[960px]:m-0 min-[960px]:mt-spacing-20 min-[960px]:h-[70px] min-[960px]:w-auto min-[960px]:text-type-heading-m [:lang(en)_&]:min-[960px]:text-type-heading-s">
        {text}
      </p>
      {/* The picture pops out of the card's top, so it doesn't count toward the card's height. */}
      <img
        {...image}
        loading="lazy"
        alt=""
        className="relative -mt-[47px] ml-spacing-4 h-[117px] w-auto self-end min-[960px]:absolute min-[960px]:bottom-0 min-[960px]:mt-0 min-[960px]:ml-0 min-[960px]:h-[200px] min-[960px]:self-auto"
      />
    </li>
  )
}

/** 參與超簡單 (rumors-site ReportPage/SectionHowToUse). */
export function SectionHowToUse() {
  const { t } = useLingui()
  return (
    <section className="flex flex-col items-center justify-center bg-(--impact-orange) pt-spacing-20 pb-[90px] min-[960px]:pt-[43px] min-[960px]:pb-[54px]">
      <SectionTitle className="text-(--impact-ink)">{t`Super EASY`}</SectionTitle>
      <div className="relative mx-auto my-spacing-20 mb-[35px] w-full px-[40px] min-[960px]:mt-[40px] min-[960px]:mb-[56px] min-[960px]:w-auto min-[960px]:max-w-[1020px] min-[960px]:px-0">
        <img
          src={plane1Img}
          width={242}
          height={112}
          loading="lazy"
          alt=""
          className="absolute -top-[80px] -left-[200px] z-10 w-[240px] max-[960px]:hidden"
        />
        <img
          src={plane1Img}
          width={242}
          height={112}
          loading="lazy"
          alt=""
          className="absolute -top-[80px] -left-[40px] z-10 w-[140px] max-[960px]:hidden"
        />
        <ol className="flex flex-col gap-[40px] pt-[40px] min-[960px]:flex-row min-[960px]:gap-spacing-24 min-[960px]:pt-0 min-[1280px]:gap-[50px]">
          <HowToUseItem
            image={{ src: howToUse1Img, width: 367, height: 352 }}
            text={t`When you receive a suspicious message...`}
          />
          <HowToUseItem
            image={{ src: howToUse2Img, width: 366, height: 351 }}
            text={t`Send it to the chatbot`}
          />
          <HowToUseItem
            image={{ src: howToUse3Img, width: 367, height: 352 }}
            text={t`...And it will automatically read it, helping you get the fact-checking report.`}
          />
        </ol>
        <img
          src={plane2Img}
          width={212}
          height={165}
          loading="lazy"
          alt=""
          className="absolute -bottom-[220px] left-spacing-20 z-10 w-[88px] min-[960px]:-left-[40px] min-[960px]:w-auto"
        />
      </div>
      <ActionLink href="/about" className="text-(--impact-ink)">
        {t({ context: 'impact', message: 'More' })}
      </ActionLink>
    </section>
  )
}
