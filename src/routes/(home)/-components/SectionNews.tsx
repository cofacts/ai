import { useLingui } from '@lingui/react/macro'

import { NEWS } from '../-news'
import { SECTION_Y } from './layout'
import { useLocale } from '@/lib/i18n/useLocale'

/** 媽！我在這裡！ (rumors-site LandingPage/SectionNews): press about Cofacts in this language. */
export function SectionNews() {
  const { t } = useLingui()
  const locale = useLocale()
  return (
    <section className={`mx-auto px-[30px] ${SECTION_Y}`}>
      <h2 className="mb-spacing-16 text-center text-type-heading-m text-text-primary min-[960px]:mb-[40px] min-[960px]:text-type-heading-xl">
        {t({ context: 'landing page', message: "Look mom, it's me!" })}
      </h2>
      <ul className="mx-auto max-w-[1000px] list-disc pl-spacing-20">
        {NEWS[locale].map(([press, title, url]) => (
          <li
            key={url}
            className="my-spacing-8 text-type-body-s font-normal text-text-primary min-[960px]:text-type-heading-s"
          >
            <span>{press}</span>
            <span aria-hidden="true" className="mx-spacing-8">
              /
            </span>
            <a
              href={url}
              className="text-text-link no-underline hover:underline"
            >
              {title}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
