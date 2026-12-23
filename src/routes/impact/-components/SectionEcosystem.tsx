import { useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import { ECOSYSTEM, EMPOWER, STATS } from '../-content'
import styles from '../-impact.module.css'
import starBgImg from '../-images/star-bg.svg'
import trinityLinkImg from '../-images/ecosystem-trinity-link.webp'
import { ActionLink } from './ActionLink'
import { SectionTitle } from './SectionTitle'
import { DialogCloseButton } from '@/components/DialogCloseButton'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/** Where each of the four buttons sits on the trinity picture, as on rumors-site. */
const BUTTON_PLACES = [
  { style: { top: 0, left: '35%' }, nudge: 4 },
  { style: { left: '29%', top: '33%', width: '42%' } },
  { style: { left: '4%', bottom: '6%' }, nudge: -2 },
  { style: { right: '4%', bottom: '6%' } },
] as const

/** 事實查核生態系 (rumors-site ReportPage/SectionEcosystem and EcosystemModal). */
export function SectionEcosystem() {
  const { t } = useLingui()
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const open = openIndex === null ? null : ECOSYSTEM[openIndex]

  return (
    <div className={styles.ecosystemShadow}>
      <div
        data-surface="dark"
        className={cn(
          styles.progression,
          styles.ecosystemBackground,
          'relative isolate pt-spacing-24 pb-[calc(12.5vw+80px)] text-type-body-s text-(--impact-white) min-[960px]:pt-spacing-48 min-[960px]:pb-[10vw] min-[960px]:text-type-body-l',
        )}
      >
        <img
          src={starBgImg}
          width={1315}
          height={1369}
          loading="lazy"
          alt=""
          className="absolute top-[4vw] right-[4vw] left-[4vw] -z-10 h-[96vw] w-[92vw] object-contain object-top"
        />
        <SectionTitle className="min-[960px]:mb-spacing-48">
          {t`Fact-checking ecosystem`}
        </SectionTitle>

        <div className="relative mx-auto max-w-[100vh] px-spacing-12">
          <img
            src={trinityLinkImg}
            width={2048}
            height={1864}
            loading="lazy"
            alt=""
            className={cn('w-full', styles.breath)}
          />
          {ECOSYSTEM.map(({ title, image }, index) => {
            const { style, nudge } = BUTTON_PLACES[index] as {
              style: React.CSSProperties
              nudge?: number
            }
            return (
              <button
                key={index}
                type="button"
                onClick={() => setOpenIndex(index)}
                aria-haspopup="dialog"
                className="group absolute m-0 w-[30%] cursor-pointer"
                style={style}
              >
                <img
                  {...image}
                  loading="lazy"
                  alt=""
                  className="w-full transition-transform duration-150 ease-out group-hover:scale-110"
                  style={nudge ? { marginLeft: `${nudge}%` } : undefined}
                />
                {/* One line for short names; long ones wrap rather than run off the window. */}
                <span className="absolute bottom-0 left-1/2 w-max max-w-[7.5em] min-w-fit -translate-x-1/2 rounded-[23px] bg-(--impact-ink) px-spacing-16 py-spacing-4 text-center text-type-heading-s text-(--impact-paper) transition-transform duration-150 ease-out group-hover:-translate-y-[1em] min-[960px]:text-type-heading-m">
                  {t(title)}
                </span>
              </button>
            )
          })}
        </div>

        <Dialog
          open={open !== null}
          onOpenChange={(next) => {
            if (!next) setOpenIndex(null)
          }}
        >
          {open && (
            // The dialog is portalled out of the page, so it sets the light theme itself.
            <DialogContent
              data-theme="light"
              className="flex max-h-[calc(100dvh-2rem)] max-w-[960px] flex-col gap-spacing-16 overflow-hidden text-text-primary"
            >
              <div className="flex items-start justify-between gap-spacing-12">
                <DialogTitle className="text-type-heading-m text-text-primary">
                  {t(open.title)}
                </DialogTitle>
                <DialogCloseButton className="shrink-0" />
              </div>
              <div className="-mx-spacing-24 flex flex-col items-center gap-spacing-20 overflow-y-auto overscroll-contain px-spacing-24 min-[960px]:flex-row min-[960px]:items-start">
                <img
                  {...open.image}
                  loading="lazy"
                  alt=""
                  className="w-[178px] shrink-0 min-[960px]:w-[347px]"
                />
                <div className="flex flex-col gap-spacing-12 text-type-body-m text-text-primary">
                  <p>{t(open.body)}</p>
                  <ul className="list-disc pl-[1.5em]">
                    {open.links.map(({ href, label }) => (
                      <li key={href}>
                        <a href={href} className="text-text-link">
                          {t(label)}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </DialogContent>
          )}
        </Dialog>

        <div className="mx-auto max-w-[1024px] px-spacing-32 text-center">
          <h3 className="my-[1em] text-type-heading-s min-[960px]:text-type-heading-m">
            {t`Cofacts`}
          </h3>
          <p className="my-[1em] whitespace-pre-line">
            {t`Cofacts is our original chatbot for checking messages. It is the only open source code and the largest Chinese false information checking platform. It encourages volunteers to participate through crowd collaboration and rewards different types of volunteers to motivate their participation.`}
          </p>
        </div>

        <ul
          lang="zh-TW"
          className="mx-auto flex w-full max-w-[1024px] flex-row flex-wrap gap-spacing-24 px-spacing-32 py-spacing-48 min-[960px]:gap-[80px] min-[960px]:px-0 min-[960px]:py-[80px]"
        >
          {STATS.map(({ name, value, unit, valueFirst }) => {
            const nameEl = (
              <div className="text-type-ui-s-bold leading-[1.9] text-(--impact-paper) min-[960px]:text-type-heading-m min-[960px]:leading-[1.667]">
                {name}
              </div>
            )
            return (
              <li key={name}>
                {!valueFirst && nameEl}
                {/* The figures are display-sized: 96px at 960px and wider, beyond any
                    typography token. */}
                <span
                  className={cn(
                    'text-[36px] leading-none text-(--impact-yellow) min-[960px]:text-[96px]',
                    valueFirst && 'leading-[1.3]',
                  )}
                >
                  {value}
                </span>
                {unit && (
                  <span className="text-type-caption text-(--impact-yellow) min-[960px]:text-[35px]">
                    {unit}
                  </span>
                )}
                {valueFirst && nameEl}
              </li>
            )
          })}
        </ul>

        <div className="text-center">
          <ActionLink href="/" className="text-(--impact-yellow)">
            <span lang="zh-TW">前往 Cofacts 真的假的網站</span>
          </ActionLink>
        </div>

        <SectionTitle
          as="h2"
          lang="zh-TW"
          className="mt-[80px] mb-spacing-16 min-[960px]:mt-[96px] min-[960px]:mb-[42px]"
        >
          事實查核培力
        </SectionTitle>
        {EMPOWER.map((text) => (
          <p
            key={text}
            lang="zh-TW"
            className="mx-auto my-[1em] max-w-[604px] px-spacing-32 text-justify tracking-[0.2px]"
          >
            {text}
          </p>
        ))}
      </div>
    </div>
  )
}
