import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { msg } from '@lingui/core/macro'

import { landingArticlesQuery } from './-articles.functions'
import { Hero } from './-components/Hero'
import { SectionArticles } from './-components/SectionArticles'
import { SectionCanDo } from './-components/SectionCanDo'
import { SectionContribute } from './-components/SectionContribute'
import { SectionFeature } from './-components/SectionFeature'
import { SectionHow } from './-components/SectionHow'
import { SectionJoin } from './-components/SectionJoin'
import { SectionNews } from './-components/SectionNews'
import { Stats } from './-components/Stats'
import ogImage from './-images/og-image.png'
import { getI18n } from '@/lib/i18n/i18n'
import { getPageOrigin } from '@/lib/pageOrigin'

const SITE = msg({ context: 'home page title', message: 'Cofacts' })
const TAGLINE = msg`Message reporting chatbot and crowd-sourced fact-checking community`
const DESCRIPTION = msg`Cofacts is a collaborative system connecting instant messages and fact-check reports or different opinions together. It's a grass-root effort fighting mis/disinformation in Taiwan.`

/**
 * / — the home page (landing), ported from rumors-site pages/index.js with its content and the
 * order of its sections unchanged. There is no design for it, so like /about it uses the site
 * nav and footer, and Cofacts tokens for its colours. The page stays light: its pictures are
 * line art drawn for light backgrounds.
 */
export const Route = createFileRoute('/(home)/')({
  // head() can't use the React i18n context, so the loader translates the meta text.
  loader: async ({ context }) => {
    const i18n = await getI18n(context.locale)
    const origin = getPageOrigin()
    return {
      title: `${i18n._(SITE)} - ${i18n._(TAGLINE)}`,
      description: i18n._(DESCRIPTION),
      url: `${origin}/`,
      // Absolute: sites that show a share preview don't resolve a path.
      imageUrl: new URL(ogImage, origin).href,
    }
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: loaderData.title },
          { name: 'description', content: loaderData.description },
          { property: 'og:title', content: loaderData.title },
          { property: 'og:description', content: loaderData.description },
          { property: 'og:type', content: 'website' },
          { property: 'og:url', content: loaderData.url },
          { property: 'og:image', content: loaderData.imageUrl },
          { property: 'og:image:width', content: '702' },
          { property: 'og:image:height', content: '484' },
        ]
      : [],
  }),
  component: HomePage,
})

function HomePage() {
  // Loaded in the browser, as on rumors-site, so the page still renders when rumors-api is slow.
  const articles = useQuery(landingArticlesQuery)
  return (
    <main data-theme="light" className="bg-surface-base">
      <Hero />
      <SectionCanDo />
      <SectionArticles
        articles={articles.data}
        isError={articles.isError}
        isRetrying={articles.isFetching}
        onRetry={() => void articles.refetch()}
      />
      <SectionHow />
      <SectionFeature />
      <SectionJoin />
      <Stats />
      <SectionContribute />
      <SectionNews />
    </main>
  )
}
