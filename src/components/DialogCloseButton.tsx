import { useLingui } from '@lingui/react/macro'

import { Button } from '@/components/ui/button'
import { DialogClose } from '@/components/ui/dialog'

/**
 * The ✕ of a dialog that only needs closing (designer, cofacts/ai#230): at the top right, on the
 * title's row, so it shows without scrolling a long dialog on mobile, as on the right-side
 * drawers. A click on the backdrop and Esc close the dialog too (Base UI's default).
 */
export function DialogCloseButton({ className }: { className?: string }) {
  const { t } = useLingui()
  return (
    <DialogClose
      render={
        <Button
          variant="outline"
          size="icon-touch"
          iconStart="close"
          aria-label={t`Close`}
          className={className}
        />
      }
    />
  )
}
