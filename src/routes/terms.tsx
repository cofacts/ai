import { createFileRoute } from '@tanstack/react-router'
import { msg } from '@lingui/core/macro'
import { Trans } from '@lingui/react/macro'

import termsHtml from '../../LEGAL.md?html'
import { getPageMeta } from '@/lib/i18n/pageMeta'

/** The revisions of the user agreement. Versions 1 to 4 were written in rumors-site. */
const TERMS_REVISIONS_URL =
  'https://github.com/cofacts/rumors-site/commits/master/LEGAL.md'

/**
 * /terms — 使用者條款, ported from rumors-site pages/terms.js. The text is LEGAL.md at the repo
 * root, converted to HTML at build time (`?html`, vite.config.ts). It is the same on every host:
 * the agreement is written in zh-TW only, as on rumors-site.
 */
export const Route = createFileRoute('/terms')({
  loader: async ({ context }) => ({
    meta: await getPageMeta(context.locale, {
      title: msg`User Agreement`,
      description: msg`The user agreement of the Cofacts website, covering copyright, disputes over content, and privacy and personal data.`,
    }),
  }),
  head: ({ loaderData }) => ({ meta: loaderData?.meta }),
  component: TermsPage,
})

function TermsPage() {
  return (
    <main className="px-spacing-16 py-spacing-24 md:py-spacing-48">
      <article className="prose mx-auto max-w-[70em] wrap-anywhere prose-headings:scroll-mt-[88px] prose-blockquote:text-type-body-m prose-blockquote:not-italic prose-h1:text-type-heading-m [&_blockquote_p]:before:content-none [&_blockquote_p]:after:content-none prose-h2:text-type-heading-s md:prose-h1:text-type-heading-xl">
        <div lang="zh-TW" dangerouslySetInnerHTML={{ __html: termsHtml }} />
        <hr className="border-border-subtle" />
        <p>
          <Trans>
            See <a href={TERMS_REVISIONS_URL}>GitHub</a> for other revisions of
            the user agreement.
          </Trans>
        </p>
      </article>
    </main>
  )
}
