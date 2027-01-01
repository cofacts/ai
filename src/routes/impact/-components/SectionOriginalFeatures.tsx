import { useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import { ORIGINAL_FEATURES } from '../-content'
import styles from '../-impact.module.css'
import arrowImg from '../-images/arrow-gray.svg'
import footerImg from '../-images/footer.webp'
import starBgImg from '../-images/star-bg.webp'
import { SectionTitle } from './SectionTitle'
import type { Picture } from '../-content'
import { cn } from '@/lib/utils'

function Card({
  image,
  title,
  content,
  className,
}: {
  image: Picture
  title: string
  content: string
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex min-h-[400px] w-full flex-col rounded-[8px] bg-(--impact-white) p-spacing-20 min-[960px]:min-h-[500px] min-[960px]:px-[26px] min-[960px]:py-[30px]',
        className,
      )}
    >
      <img
        {...image}
        loading="lazy"
        alt=""
        className="mb-spacing-12 h-[100px] w-auto self-center min-[960px]:mb-spacing-24 min-[960px]:h-[170px]"
      />
      <h3 className="mx-auto mb-spacing-16 w-[175px] text-type-heading-s whitespace-pre-line text-(--impact-ink) min-[960px]:mx-0 min-[960px]:mb-spacing-24 min-[960px]:w-auto min-[960px]:text-type-heading-m">
        {title}
      </h3>
      <p className="mx-auto w-[175px] text-type-body-s whitespace-pre-line text-(--impact-ink) min-[960px]:mx-0 min-[960px]:w-auto min-[960px]:text-type-body-l">
        {content}
      </p>
    </div>
  )
}

/** Below 960px the cards come one at a time, with arrows (rumors-site MobileFeatures). */
function MobileFeatures() {
  const { t } = useLingui()
  const [index, setIndex] = useState(0)
  const feature = ORIGINAL_FEATURES[index]!
  const last = ORIGINAL_FEATURES.length - 1
  // At an end the arrow is hidden but its button stays, so keyboard focus is not lost.
  const atStart = index === 0
  const atEnd = index === last
  return (
    <div className="relative mx-auto max-w-[360px] min-[960px]:hidden">
      <button
        type="button"
        onClick={() => {
          if (!atStart) setIndex(index - 1)
        }}
        aria-disabled={atStart}
        aria-label={t`Previous`}
        className="absolute top-[128px] left-[9px] rotate-180 px-[15px] py-spacing-8 aria-disabled:cursor-default"
      >
        <img
          src={arrowImg}
          width={14}
          height={31}
          loading="lazy"
          alt=""
          className={atStart ? 'invisible' : undefined}
        />
      </button>
      <div aria-live="polite">
        <Card
          image={feature.image}
          title={t(feature.title)}
          content={t(feature.content)}
        />
      </div>
      <button
        type="button"
        onClick={() => {
          if (!atEnd) setIndex(index + 1)
        }}
        aria-disabled={atEnd}
        aria-label={t`Next`}
        className="absolute top-[128px] right-[9px] px-[15px] py-spacing-8 aria-disabled:cursor-default"
      >
        <img
          src={arrowImg}
          width={14}
          height={31}
          loading="lazy"
          alt=""
          className={atEnd ? 'invisible' : undefined}
        />
      </button>
    </div>
  )
}

/** Cofacts 原創功能一覽 (rumors-site ReportPage/SectionOriginalFeatures). */
export function SectionOriginalFeatures() {
  const { t } = useLingui()
  return (
    <section
      className={cn(
        styles.originalFeaturesBackground,
        'relative px-spacing-32 pt-[calc(12.5vw+20px)] pb-[400px] min-[960px]:px-spacing-20 min-[960px]:pt-[calc(12.5vw+120px)]',
      )}
    >
      <img
        src={starBgImg}
        width={1381}
        height={1060}
        loading="lazy"
        alt=""
        className="absolute top-0 left-0 h-[500px] w-full object-cover"
      />
      <SectionTitle className="relative mb-spacing-32 text-(--impact-white) min-[960px]:mb-[68px]">
        {t`Cofacts original features`}
      </SectionTitle>
      <ul className="relative mx-auto flex max-w-[1100px] flex-wrap justify-between max-[960px]:hidden">
        {ORIGINAL_FEATURES.map((feature) => (
          <li key={feature.image.src} className="m-[10px] w-[calc(33%-20px)]">
            <Card
              image={feature.image}
              title={t(feature.title)}
              content={t(feature.content)}
              className="h-full"
            />
          </li>
        ))}
      </ul>
      <MobileFeatures />
      <img
        src={footerImg}
        width={1694}
        height={824}
        loading="lazy"
        alt=""
        className="absolute bottom-0 left-0 h-[400px] w-full object-cover object-bottom min-[960px]:h-[824px]"
      />
    </section>
  )
}
