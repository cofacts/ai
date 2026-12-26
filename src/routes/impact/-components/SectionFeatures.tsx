import { useLingui } from '@lingui/react/macro'

import { FEATURES } from '../-content'
import { SectionTitle } from './SectionTitle'
import { cn } from '@/lib/utils'

/** Cofacts 特色 (rumors-site ReportPage/SectionFeatures). */
export function SectionFeatures() {
  const { t } = useLingui()
  return (
    <section className="pt-[40px] pb-[72px]">
      <SectionTitle className="mb-[50px] text-(--impact-ink) min-[960px]:mb-[72px]">
        {t`Features of Cofacts`}
      </SectionTitle>
      <ul className="mx-auto flex max-w-[600px] flex-col min-[960px]:max-w-[1070px] min-[960px]:flex-row">
        {FEATURES.map(({ image, title, content, mobileReverse }) => (
          <li
            key={image.src}
            className={cn(
              'mx-[30px] mb-spacing-20 flex flex-row items-start min-[960px]:mx-[25px] min-[960px]:mb-0 min-[960px]:w-full min-[960px]:flex-col min-[960px]:items-center',
              mobileReverse && 'max-[960px]:flex-row-reverse',
            )}
          >
            <img
              {...image}
              loading="lazy"
              alt=""
              className="h-[100px] w-auto shrink-0 min-[960px]:h-[170px]"
            />
            <div
              className={cn(
                'ml-[10px] min-[960px]:ml-0',
                mobileReverse && 'max-[960px]:mr-[10px] max-[960px]:ml-0',
              )}
            >
              <h3
                lang={typeof title === 'string' ? 'zh-TW' : undefined}
                className={cn(
                  'mt-spacing-8 mb-spacing-8 text-left text-type-heading-s text-(--impact-ink) min-[960px]:mt-spacing-4 min-[960px]:mb-[18px] min-[960px]:text-center min-[960px]:text-type-heading-m',
                  mobileReverse && 'max-[960px]:text-right',
                )}
              >
                {typeof title === 'string' ? title : t(title)}
              </h3>
              <p className="text-justify text-type-body-s tracking-[1.5px] text-(--impact-ink-muted) min-[960px]:text-type-body-l">
                {t(content)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
