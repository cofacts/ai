import { useId, useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import type { TutorialArticle } from '../-content/types'
import { Flag } from '@/components/Flag'
import { MaterialIcon } from '@/components/icons/MaterialIcon'
import { useLocale } from '@/lib/i18n/useLocale'
import { cn } from '@/lib/utils'

/**
 * Penpot Content/QACard + Content/QACard-Answer: one tutorial article. The card shows the title,
 * subtitle and summary; 展開詳細 opens the steps in a second card below it, joined by a line.
 * `tone` follows the tab, as rumors-site's yellow / blue articles do.
 */
export function QACard({
  number,
  tone,
  article,
  className,
}: {
  number: number
  tone: 'accent' | 'info'
  article: TutorialArticle
  className?: string
}) {
  const { t } = useLingui()
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const answerId = useId()
  const steps = article.subContent ?? []

  return (
    <article className={cn('flex flex-col', className)}>
      <div className="relative flex flex-col gap-spacing-24 rounded-radius-10 bg-surface-base px-spacing-16 pt-spacing-64 pb-spacing-32 md:px-spacing-32">
        <Flag tone={tone} className="absolute top-[15px] left-0">
          {number}
        </Flag>
        <div className="flex flex-col gap-spacing-8">
          <h2 className="text-type-heading-m text-text-primary">
            {t(article.title)}
          </h2>
          <p className="text-type-body-m text-text-tertiary">
            {t(article.subTitle)}
          </p>
        </div>
        {article.content && (
          <p className="text-type-body-m whitespace-pre-line text-text-primary">
            {t(article.content)}
          </p>
        )}
        {steps.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={answerId}
            onClick={() => setOpen((o) => !o)}
            className="-mx-spacing-16 -mb-spacing-32 flex items-center justify-center gap-spacing-20 border-t border-border-subtle py-spacing-8 text-type-ui-m text-text-tertiary md:-mx-spacing-32"
          >
            {open ? t`Close` : t`Details`}
            <MaterialIcon
              name="keyboard_arrow_down"
              className={cn(
                'text-icon-default transition-transform motion-reduce:transition-none',
                open && 'rotate-180',
              )}
            />
          </button>
        )}
      </div>
      {steps.length > 0 && (
        <div
          id={answerId}
          inert={!open}
          className={cn(
            'grid transition-[grid-template-rows] duration-300 motion-reduce:transition-none',
            open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
          )}
        >
          <div className="overflow-hidden">
            <div
              aria-hidden="true"
              className="ml-spacing-32 h-spacing-16 border-l border-border-subtle md:h-[48px]"
            />
            <ol className="flex flex-col gap-spacing-24 rounded-radius-10 bg-surface-base p-spacing-16 md:p-spacing-32">
              {steps.map((step, i) => {
                const stepNo = i + 1
                return (
                  <li key={i} className="flex flex-col gap-spacing-12">
                    <h3 className="flex flex-wrap gap-spacing-12 text-type-heading-xs">
                      <span className="text-status-opinion">
                        {t`Step ${stepNo}`}
                      </span>
                      <span className="text-text-primary">{t(step.title)}</span>
                    </h3>
                    {step.content?.map((item, j) =>
                      item.type === 'image' || item.type === 'screenshot' ? (
                        <img
                          key={j}
                          src={
                            item.type === 'image'
                              ? item.data
                              : item.data[locale]
                          }
                          alt=""
                          loading="lazy"
                          className="mx-auto max-w-full"
                        />
                      ) : item.type === 'link' ? (
                        <a
                          key={j}
                          href={item.data}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-type-body-m [overflow-wrap:anywhere] text-text-link underline"
                        >
                          {item.data}
                        </a>
                      ) : (
                        <p
                          key={j}
                          className="text-type-body-m whitespace-pre-line text-text-tertiary"
                        >
                          {t(item.data)}
                        </p>
                      ),
                    )}
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
      )}
    </article>
  )
}
