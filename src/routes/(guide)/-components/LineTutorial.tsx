import { useId, useState } from 'react'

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
    title: 'Line 上收到可疑訊息',
    content:
      '熱心的親朋好友常常分享各種訊息時，但看完後心中或許有些困惑，不知道裡面的內容真實性有多少？',
    images: [step1A],
  },
  {
    title: '分享轉傳訊息到「真的假的」機器人',
    content:
      '此時你可以把可疑訊息分享給我們的「真的假的」聊天機器人，我們的機器人會收錄新謠言到我們的網站平台，並比對有沒有類似的查核回應',
    images: [step2A, step2B],
  },
  {
    title: '收錄到「真的假的」共享平台',
    content:
      '被收錄到平台後，所有人都可以到 cofacts 網站上檢視可疑訊息，並參與討論查核訊息',
    images: [step3A, step3B],
  },
  {
    title: '編輯志工在平台上查核提供意見',
    content:
      '每一個網友志工都可以登入平台，提供自己查核的結果，查核過程中必須附上相關出處，佐證自己的查核結果。',
    images: [step4A],
  },
  {
    title: '機器人自動回應群眾的消息',
    content:
      '被查核的結果就可以在聊天機器人中出現，讓廣大網友查詢使用了，如果你覺得查核回應不夠好，可以自己也新增一個查核回應。',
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
  const [active, setActive] = useState(0)
  const [shot, setShot] = useState(0)
  const baseId = useId()
  const step = STEPS[active] ?? STEPS[0]!

  return (
    <div className="flex flex-col items-center gap-spacing-24 md:flex-row md:items-start md:justify-center md:gap-spacing-32">
      <div className="flex shrink-0 flex-col items-center gap-spacing-8">
        <figure className="relative w-[280px] max-w-full md:w-[320px]">
          <img src={device} alt="" className="w-full" />
          <img
            src={step.images[shot]}
            alt={`${step.title}的 LINE 畫面`}
            className="absolute right-[5%] bottom-0 aspect-[750/776] w-[90%] object-cover object-top"
          />
        </figure>
        {step.images.length > 1 && (
          <div className="flex items-center gap-spacing-12">
            <Button
              variant="outline"
              size="md"
              iconStart="keyboard_arrow_left"
              aria-label="上一張"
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
              aria-label="下一張"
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
            <li key={s.title}>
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
                    'w-full rounded-radius-5 px-spacing-16 py-spacing-8 text-left text-type-ui-l-bold',
                    open
                      ? 'bg-surface-accent text-text-on-accent'
                      : 'bg-surface-base text-text-primary hover:bg-surface-selected',
                  )}
                >
                  {s.title}
                </button>
              </h3>
              <p
                id={`${baseId}-${i}`}
                hidden={!open}
                className="mx-spacing-12 bg-surface-base px-spacing-16 py-spacing-12 text-type-body-m text-text-secondary"
              >
                {s.content}
              </p>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
