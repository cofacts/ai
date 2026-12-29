import { useLingui } from '@lingui/react/macro'

import type { UserBadge } from '../-user.functions'
import { DialogCloseButton } from '@/components/DialogCloseButton'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { splitLinks } from '@/lib/linkify'

type BadgeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Shown as the dialog title while the badge details are loading. */
  badgeName: string
  badge: Pick<UserBadge, 'name' | 'description' | 'icon'> | null | undefined
  loading?: boolean
  error?: boolean
}

/**
 * Dialog displaying a user's major badge icon and description. The description is rendered as
 * plain text (never raw HTML), preserving line breaks and turning http(s) URLs into links.
 */
export function BadgeDialog({
  open,
  onOpenChange,
  badgeName,
  badge,
  loading = false,
  error = false,
}: BadgeDialogProps) {
  const { t } = useLingui()
  const title = badge?.name || badgeName || t`Loading…`

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-[600px] flex-col gap-spacing-16 overflow-hidden">
        <div className="flex items-start justify-between gap-spacing-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogCloseButton className="shrink-0" />
        </div>
        <div className="-mx-spacing-24 overflow-y-auto overscroll-contain px-spacing-24">
          {loading ? (
            <p
              className="text-type-body-m text-text-secondary"
              aria-busy="true"
            >
              {t`Loading…`}
            </p>
          ) : error || !badge ? (
            <p role="alert" className="text-type-body-m text-status-incorrect">
              {t`Error loading badge details`}
            </p>
          ) : (
            <div className="flex flex-col gap-spacing-20 sm:flex-row sm:items-start sm:gap-spacing-24">
              {badge.description && (
                <p className="min-w-0 flex-1 text-type-body-m whitespace-pre-wrap wrap-anywhere text-text-secondary">
                  {splitLinks(badge.description).map((part, index) =>
                    part.type === 'link' ? (
                      <a
                        key={index}
                        href={part.value}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-text-link underline"
                      >
                        {part.value}
                        <span className="sr-only">
                          {t` (opens in a new tab)`}
                        </span>
                      </a>
                    ) : (
                      part.value
                    ),
                  )}
                </p>
              )}
              {badge.icon && (
                <div className="flex shrink-0 justify-center sm:w-[150px]">
                  <img
                    src={badge.icon}
                    alt=""
                    width={150}
                    height={150}
                    loading="lazy"
                    className="h-auto w-full max-w-[150px] object-contain"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
