import { useLingui } from '@lingui/react/macro'

import bgBottomMobileImg from '../-images/influence-bg-bottom-mobile.webp'
import bgBottomImg from '../-images/influence-bg-bottom.webp'
import bgTopImg from '../-images/influence-bg-top.webp'
import { SectionTitle } from './SectionTitle'
import type { Locale } from '@/lib/i18n/locale'
import { useLocale } from '@/lib/i18n/useLocale'

/** The report video in each language, from rumors-site's LOCALE switch. */
const VIDEO_ID: Record<Locale, string> = {
  en: 'aghmzdmnU-w',
  'zh-TW': 'xzXx3Gm01Lg',
  ja: 'JGqtCQveBYY',
}

/** 社群影響力 (rumors-site ReportPage/SectionInfluence). */
export function SectionInfluence() {
  const { t } = useLingui()
  const locale = useLocale()
  return (
    <section className="relative bg-(--impact-cream) pt-[40px] min-[960px]:pt-[112px]">
      <img
        src={bgTopImg}
        width={1440}
        height={200}
        loading="lazy"
        alt=""
        className="absolute top-0 w-full"
      />
      <SectionTitle className="mb-spacing-48 text-(--impact-ink) min-[960px]:mb-[77px]">
        {t`Community Influence`}
      </SectionTitle>
      <div className="relative mx-auto mb-spacing-20 aspect-video w-[calc(100%-36px)] min-[960px]:mb-[53px] min-[960px]:w-full min-[960px]:max-w-[1020px]">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID[locale]}`}
          title={t`Community Influence`}
          loading="lazy"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      </div>
      <p className="my-[1em] px-spacing-32 text-center text-type-caption whitespace-pre-line text-(--impact-ink) min-[960px]:px-0 min-[960px]:text-type-body-l">
        {t`External and internal propaganda have caused the people to lose their trust in media and information. Cofacts took the lead in making a change, establishing a platform and creating a chatbot with fact-checking capabilities. We automated the process of combating false information through artificial intelligence and machine learning, in order to avoid exhausting professional reviewers and provide review resources.`}
      </p>
      <picture>
        <source media="(max-width: 599px)" srcSet={bgBottomMobileImg} />
        <img
          src={bgBottomImg}
          width={1440}
          height={258}
          loading="lazy"
          alt=""
          className="mt-[30px] block h-[110px] w-full object-cover object-bottom min-[600px]:mt-0 min-[600px]:h-auto"
        />
      </picture>
    </section>
  )
}
