import { useId, useRef } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { RefObject } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

type CopyFeedDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  feedUrl: string
  /** Where focus goes when the dialog closes: the menu item that opened it is gone by then. */
  finalFocus?: RefObject<HTMLElement | null>
}

/**
 * Not in Penpot or rumors-site. 取得 RSS Feed 連結 opens it when the browser would not copy
 * (no clipboard permission, or not a secure context): the link is selected in a field, ready to
 * copy by hand. A menu can't hold the field, since it takes the keys for moving between items.
 */
export function CopyFeedDialog({
  open,
  onOpenChange,
  feedUrl,
  finalFocus,
}: CopyFeedDialogProps) {
  const { t } = useLingui()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        initialFocus={inputRef}
        finalFocus={finalFocus}
        className="max-w-[480px]"
      >
        <div className="flex items-start justify-between gap-spacing-8">
          <DialogTitle>{t`RSS feed link`}</DialogTitle>
          <DialogClose
            render={
              <Button
                variant="outline"
                size="icon-touch"
                iconStart="close"
                aria-label={t`Close`}
                className="-mt-spacing-4 -mr-spacing-8 border-transparent"
              />
            }
          />
        </div>
        <DialogDescription className="text-type-body-m text-text-primary">
          {t`Couldn't copy it. Select the link below and copy it yourself.`}
        </DialogDescription>
        <label htmlFor={inputId} className="sr-only">
          {t`RSS feed link`}
        </label>
        <Input
          ref={inputRef}
          id={inputId}
          readOnly
          value={feedUrl}
          onFocus={(e) => e.currentTarget.select()}
        />
      </DialogContent>
    </Dialog>
  )
}
