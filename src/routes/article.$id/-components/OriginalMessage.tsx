import { useId } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { ReactNode } from 'react'

import { MaterialIcon } from '@/components/icons/MaterialIcon'

/**
 * Penpot Content/OriginalMessage and OriginalMessage-Mobile (State: Collapsed / Expanded): the
 * message being replied to, in a bar under the site nav, for both editor pages. Expanded, it
 * scrolls inside a limited height and reaching its end doesn't scroll the page (方案 B in the
 * designer's comment thread on the editor). The caller holds `open`, so it can collapse the bar
 * when the editor gets focus.
 */
export function OriginalMessage({
  excerpt,
  open,
  onOpenChange,
  children,
}: {
  /** The start of the message as one line, shown in the collapsed bar. */
  excerpt: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The whole message: its text, media and link previews. */
  children: ReactNode
}) {
  const { t } = useLingui()
  const id = useId()
  return (
    <div className="bg-surface-selected">
      <div className="mx-auto w-full max-w-[1136px] px-spacing-20 md:px-spacing-48">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => onOpenChange(!open)}
          className="flex min-h-[46px] w-full cursor-pointer items-center gap-spacing-32 py-spacing-8 text-left text-type-ui-m text-text-primary"
        >
          <span className="flex shrink-0 items-center gap-spacing-16">
            {open ? t`Close the original message` : t`The original message`}
            <MaterialIcon
              name={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
              size={30}
            />
          </span>
          {!open && excerpt && (
            <span className="min-w-0 truncate text-text-secondary">
              {excerpt}
            </span>
          )}
        </button>
        <div id={id} hidden={!open} className="relative md:pb-spacing-32">
          <div
            role="region"
            aria-label={t`The original message`}
            // Scrollable, so a keyboard user must be able to focus it.
            tabIndex={0}
            className="max-h-[240px] overflow-y-auto overscroll-contain rounded-t-radius-10 bg-surface-base [scrollbar-width:thin] md:max-h-[480px] md:rounded-radius-5"
          >
            {/* The bottom padding lets the last line scroll clear of the fade. */}
            <div className="flex flex-col gap-spacing-20 p-spacing-20 pb-[40px] md:p-spacing-32 md:pb-[40px]">
              {children}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[40px] bg-linear-to-t from-surface-base to-transparent md:bottom-spacing-32 md:rounded-b-radius-5"
          />
        </div>
      </div>
    </div>
  )
}
