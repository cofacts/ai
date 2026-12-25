import { useLingui } from '@lingui/react/macro'

import feature1Img from '../-images/feature-1.webp'
import feature2Img from '../-images/feature-2.webp'
import feature3Img from '../-images/feature-3.webp'
import feature4Img from '../-images/feature-4.webp'

/** The four features on the dark band (rumors-site LandingPage/SectionFeature). */
export function SectionFeature() {
  const { t } = useLingui()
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
      className="bg-surface-dark px-[35px] py-[30px] text-text-on-dark min-[960px]:px-[55px] min-[960px]:pt-[87px] min-[960px]:pb-[65px]"
    >
      <ul className="mx-auto flex max-w-[1075px] flex-wrap justify-between">
        {features.map(({ image, title, content }) => (
          <li
            key={image}
            className="my-[30px] flex w-[calc(50%-20px)] flex-col items-center min-[960px]:my-0 min-[960px]:w-[calc(25%-25px)] min-[1280px]:w-[calc(25%-40px)]"
          >
            <img
              src={image}
              alt=""
              width={160}
              height={160}
              loading="lazy"
              className="mb-spacing-12 w-full max-w-[110px] min-[960px]:mb-[36px] min-[960px]:max-w-[160px]"
            />
            <h3 className="mb-spacing-12 text-center text-type-heading-m font-normal min-[960px]:mb-[23px]">
              {title}
            </h3>
            <p className="text-justify text-type-body-s min-[960px]:text-type-body-l">
              {content}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
