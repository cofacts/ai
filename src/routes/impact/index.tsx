import { createFileRoute } from '@tanstack/react-router'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'

import { Banner } from './-components/Banner'
import { SectionEcosystem } from './-components/SectionEcosystem'
import { SectionFeatures } from './-components/SectionFeatures'
import { SectionHowToUse } from './-components/SectionHowToUse'
import { SectionInfluence } from './-components/SectionInfluence'
import { SectionOriginalFeatures } from './-components/SectionOriginalFeatures'
import { SectionSponsor } from './-components/SectionSponsor'
import { SectionTower } from './-components/SectionTower'
import styles from './-impact.module.css'
import introBgImg from './-images/intro-bg.webp'
import { getPageMeta } from '@/lib/i18n/pageMeta'
import { cn } from '@/lib/utils'

/**
 * /impact — Cofacts 社會影響力報告, ported from rumors-site pages/impact.js with its content and
 * layout unchanged. Like rumors-site, it has neither the site nav nor the footer.
 */
export const Route = createFileRoute('/impact/')({
  staticData: { hideGlobalNav: true, hideGlobalFooter: true },
  loader: async ({ context }) => ({
    meta: await getPageMeta(context.locale, {
      title: msg`Cofacts social impact report`,
      description: msg`Cofacts is the earliest-developed fact-checking chatbot.`,
    }),
  }),
  head: ({ loaderData }) => ({ meta: loaderData?.meta }),
  component: ImpactPage,
})

function ImpactPage() {
  const { t } = useLingui()
  return (
    // The report's pictures have no dark version, so the page stays light.
    <main
      data-theme="light"
      className={cn(styles.palette, 'overflow-x-hidden bg-(--impact-grey)')}
    >
      <Banner />
      <section
        className="bg-cover bg-center px-spacing-32 pt-spacing-32 pb-[78px] text-center text-(--impact-white) min-[960px]:px-[30px] min-[960px]:pt-[90px] min-[960px]:pb-[118px]"
        style={{ backgroundImage: `url(${introBgImg})` }}
      >
        <h2 className="mb-[18px] text-type-heading-m min-[960px]:mb-spacing-24 min-[960px]:text-type-heading-xl min-[960px]:tracking-[5px]">
          {t`Individual strengths converge to exert the greatest power`}
        </h2>
        <p className="mx-auto mb-[18px] max-w-[820px] text-type-body-l">
          {t`Cofacts is the earliest-developed fact-checking chatbot. The project was launched in 2016 by the engineers, proposed to the civic tech community, and accomplished by a group of volunteers. The team members meet up weekly to maintain the project's dynamic.`}
        </p>
        <p className="mx-auto mb-[18px] max-w-[820px] text-type-body-l">
          {t`At present, there have been more than 45,000 verified pieces of content in our database. Through investing human and other resources, the project is to reverse harms to democracy and society caused by misinformation.`}
        </p>
      </section>
      <SectionHowToUse />
      <SectionInfluence />
      <SectionEcosystem />
      <SectionTower />
      <SectionFeatures />
      <SectionSponsor />
      <SectionOriginalFeatures />
    </main>
  )
}
