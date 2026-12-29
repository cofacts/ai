import { Trans, useLingui } from '@lingui/react/macro'

import {
  TERMS_AUTHOR_URL,
  TERMS_LICENSE_URL,
  TERMS_SHORT_LICENSE,
} from '@/lib/terms'
import { cn } from '@/lib/utils'

/**
 * The license notice under fact-check replies (rumors-site `getTermsString(t\`The content
 * above\`, true)`): who wrote the content above, its CC BY-SA 4.0 license, and that whoever
 * reuses it must credit the community and link to each item. Show it only when there is content
 * above it.
 */
export function LicenseNotice({ className }: { className?: string }) {
  const { t } = useLingui()
  const author = t`Cofacts message reporting chatbot and crowd-sourced fact-checking community`
  const license = t`Creative Commons Attribution-ShareAlike 4.0`

  return (
    <p
      className={cn(
        'text-type-caption text-text-secondary md:text-type-body-s',
        className,
      )}
    >
      <Trans>
        The content above by{' '}
        <a href={TERMS_AUTHOR_URL} className="underline">
          {author}
        </a>{' '}
        is licensed under{' '}
        <a href={TERMS_LICENSE_URL} className="underline">
          {license} ({TERMS_SHORT_LICENSE})
        </a>
        , the community name and the provenance link for each item shall be
        fully cited for further reproduction or redistribution.
      </Trans>
    </p>
  )
}
