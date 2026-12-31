import { useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import feature1Img from '../-images/feature-1.webp'
import feature2Img from '../-images/feature-2.webp'
import feature3Img from '../-images/feature-3.webp'
import feature4Img from '../-images/feature-4.webp'
import { SECTION_Y } from './layout'
import { cn } from '@/lib/utils'

/** The four features on the dark band (rumors-site LandingPage/SectionFeature). */
export function SectionFeature() {
  const { t } = useLingui()
  // Phones: which feature the sideways row shows, for the dots under it.
  const rowRef = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(0)
  const cardStep = () => {
    const first = rowRef.current?.querySelector('li')
    const second = first?.nextElementSibling
    return first && second instanceof HTMLElement
      ? second.offsetLeft - first.offsetLeft
      : 1
  }
  const updateCurrent = () => {
    const row = rowRef.current
    if (row) setCurrent(Math.round(row.scrollLeft / cardStep()))
  }
  const scrollToFeature = (index: number) =>
    rowRef.current?.scrollTo({ left: index * cardStep(), behavior: 'smooth' })
  const features = [
    {
      image: feature1Img,
      title: t`Real-Time Response`,
      content: t`Once someone respond to your pending request, the chatbot will answer you through LINE. It's fast and immediate, you don't even have to wait. Better yet, you don't even need to say ‘thank you'. Ask the bot to verify for you, no need to feel uncomfortable asking it for favors.`,
    },
    {
      image: feature2Img,
      title: t`Crowdsourcing`,
      content: t`Anyone can verify and respond to other's requests on possible hoax and upload it into our database. We encourage citizens to join our program, even invite your mom and dad to join.`,
    },
    {
      image: feature3Img,
      title: t`Different Views`,
      content: t`Knowing what's fact and what's an opinion. Seeing different sides of the story makes you realize your own blindspot, allowing everyone to respect each other's perspectives.`,
    },
    {
      image: feature4Img,
      title: t`Open Source Authorization`,
      content: t`Codes of different patches, meeting records and database statistics are all opened to public. We encourage more open source data; work and share with others in a transparent environment, create different possibilities.`,
    },
  ]
  return (
    <section
      data-surface="dark"
      className={cn(
        SECTION_Y,
        'bg-surface-dark px-[35px] text-text-on-dark min-[960px]:px-[55px]',
      )}
    >
      {/* On phones the features scroll sideways, one and a bit at a time. Focusable, so the
          row can be scrolled with the keyboard. */}
      <div
        ref={rowRef}
        onScroll={updateCurrent}
        role="region"
        aria-label={t`Cofacts features`}
        tabIndex={0}
        className="-mx-[35px] snap-x snap-mandatory scroll-px-[35px] overflow-x-auto [scrollbar-width:none] min-[960px]:mx-0 min-[960px]:overflow-visible [&::-webkit-scrollbar]:hidden"
      >
        <ul className="flex w-max gap-spacing-32 px-[35px] min-[960px]:mx-auto min-[960px]:w-auto min-[960px]:max-w-[1075px] min-[960px]:justify-between min-[960px]:gap-0 min-[960px]:px-0">
          {features.map(({ image, title, content }) => (
            <li
              key={image}
              className="flex w-[260px] shrink-0 snap-start flex-col items-center min-[960px]:w-[calc(25%-25px)] min-[1280px]:w-[calc(25%-40px)]"
            >
              <img
                src={image}
                alt=""
                width={160}
                height={160}
                loading="lazy"
                className="mb-spacing-12 w-full max-w-[110px] min-[960px]:mb-[36px] min-[960px]:max-w-[160px]"
              />
              <h3 className="mb-spacing-12 text-center text-type-heading-s min-[960px]:mb-spacing-20 min-[960px]:text-type-heading-m">
                {title}
              </h3>
              <p className="text-justify text-type-body-s min-[960px]:text-type-body-l">
                {content}
              </p>
            </li>
          ))}
        </ul>
      </div>
      {/* Phones only: where the row is, and a way to move it without swiping. */}
      <div className="mt-spacing-24 flex justify-center min-[960px]:hidden">
        {features.map(({ image, title }, index) => (
          <button
            key={image}
            type="button"
            aria-label={title}
            aria-current={index === current ? 'true' : undefined}
            onClick={() => scrollToFeature(index)}
            className="flex size-[32px] items-center justify-center"
          >
            <span
              className={cn(
                'size-[8px] rounded-full',
                index === current
                  ? 'bg-surface-accent'
                  : 'bg-border-on-dark-strong',
              )}
            />
          </button>
        ))}
      </div>
    </section>
  )
}
