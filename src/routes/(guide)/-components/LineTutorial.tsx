import { useId, useState } from 'react'
import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'

import device from '../-images/device.webp'
import step1A from '../-images/line-step-1-1.webp'
import step2A from '../-images/line-step-2-1.webp'
import step2B from '../-images/line-step-2-2.webp'
import step3A from '../-images/line-step-3-1.webp'
import step3B from '../-images/line-step-3-2.webp'
import step4A from '../-images/line-step-4-1.webp'
import step5A from '../-images/line-step-5-1.webp'
import step5B from '../-images/line-step-5-2.webp'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Ported from rumors-site components/Tutorial/LineTutorial.js (content unchanged).
const STEPS = [
  {
    id: 1,
    title: msg`Received doubtful messages from social platform`,
    content: msg`While a lot of instant messages are disseminated among our friends' chatroom, you might feel confused whether the information is fake or not.`,
    images: [step1A],
  },
  {
    id: 2,
    title: msg`Share this message to Cofacts`,
    content: msg`You are encouraged to share the suspicious message to Cofacts chatbot, Cofacts chatbot would help you submit the misinformation to Cofacts fact-checking platform for receiving similar fact-check reports.`,
    images: [step2A, step2B],
  },
  {
    id: 3,
    title: msg`Submit to Cofacts database & fact-checking platform`,
    content: msg`Everyone could review the suspicious messages on Cofacts platform, and discuss the fact-checking process and detail.`,
    images: [step3A, step3B],
  },
  {
    id: 4,
    title: msg`Fact checkers would comment fact-checking detail on the platform.`,
    content: msg`Every volunteer could log in to the Cofacts platform, and submit their fact-checking reports. Volunteers are asked to provide reference and explanation for the fact-checking.`,
    images: [step4A],
  },
  {
    id: 5,
    title: msg`Cofacts chatbot would reply this automatically`,
    content: msg`Fact-checking contribution would be seen via Cofacts chatbot for everyone; if you think you could improve the content, you are encouraged to submit a new fact-checking reply.`,
    images: [step5A, step5B],
  },
]

/**
 * 可疑訊息怎麼被查核的？ on /about. Penpot draws it as a screenshot of rumors-site's version:
 * a phone showing the LINE screen for the open step, and the five steps beside it, one open at a
 * time. rumors-site auto-advanced the screenshots; here the arrows under the phone switch them, so
 * nothing moves on its own (WCAG 2.2.2). Every screenshot is cropped to step 1's 750:776 screen from
 * the top, so the taller ones stay inside the phone; the status bar is trimmed from the image files.
 */
export function LineTutorial() {
  const { t } = useLingui()
  const [active, setActive] = useState(0)
  const [shot, setShot] = useState(0)
  const baseId = useId()
  const step = STEPS[active] ?? STEPS[0]!
  const stepTitle = t(step.title)

  return (
    <div className="flex flex-col items-center gap-spacing-24 md:flex-row md:items-start md:justify-center md:gap-spacing-32">
      <div className="flex shrink-0 flex-col items-center gap-spacing-8">
        <figure className="relative w-[280px] max-w-full md:w-[320px]">
          <img src={device} alt="" className="w-full" />
          <img
            src={step.images[shot]}
            alt={t`LINE screen for ${stepTitle}`}
            className="absolute right-[5%] bottom-0 aspect-[750/776] w-[90%] object-cover object-top"
          />
        </figure>
        {step.images.length > 1 && (
          <div className="flex items-center gap-spacing-12">
            <Button
              variant="outline"
              size="md"
              iconStart="keyboard_arrow_left"
              aria-label={t`Previous image`}
              disabled={shot === 0}
              onClick={() => setShot((s) => s - 1)}
            />
            <span
              aria-live="polite"
              className="min-w-[40px] text-center text-type-ui-s text-text-secondary"
            >
              {shot + 1} / {step.images.length}
            </span>
            <Button
              variant="outline"
              size="md"
              iconStart="keyboard_arrow_right"
              aria-label={t`Next image`}
              disabled={shot === step.images.length - 1}
              onClick={() => setShot((s) => s + 1)}
            />
          </div>
        )}
      </div>
      <ol className="flex w-full max-w-[404px] flex-col gap-spacing-12">
        {STEPS.map((s, i) => {
          const open = i === active
          return (
            <li key={s.id}>
              <h3>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`${baseId}-${i}`}
                  onClick={() => {
                    setActive(i)
                    setShot(0)
                  }}
                  className={cn(
                    'w-full rounded-radius-5 px-spacing-16 py-spacing-8 text-left text-type-heading-s',
                    open
                      ? 'bg-surface-accent text-text-on-accent'
                      : 'bg-surface-base text-text-primary hover:bg-surface-selected',
                  )}
                >
                  {t(s.title)}
                </button>
              </h3>
              <p
                id={`${baseId}-${i}`}
                hidden={!open}
                className="mx-spacing-12 bg-surface-base px-spacing-16 py-spacing-12 text-type-body-m text-text-secondary"
              >
                {t(s.content)}
              </p>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
