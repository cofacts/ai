import { useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'

import { MaterialIcon } from '@/components/icons/MaterialIcon'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

// The ones that help structure a reply, then a few faces.
const EMOJIS = [
  ...['✅', '❌', '⭕', '⚠️', '❗', '❓', '📌', '💡'],
  ...['🔍', '🔗', '📰', '📄', '📷', '🎬', '📊', '📅'],
  ...['👉', '👇', '👍', '👎', '🙏', '💪', '👏', '🤔'],
  ...['😊', '😅', '😢', '😡', '😱', '💊', '💰', '📢'],
]

/** The 表情符號 button of the reply editor's toolbar. rumors-site has emoji-mart's full picker. */
export function EmojiButton({
  className,
  onPick,
}: {
  className: string
  onPick: (emoji: string) => void
}) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const picked = useRef(false)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        picked.current = false
        setOpen(next)
      }}
    >
      <PopoverTrigger className={className} aria-label={t`Add an emoji`}>
        <MaterialIcon name="add_reaction" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t`Add an emoji`}
        // Esc goes back to the button. onPick moves the focus to the text, so closing after a
        // pick must not take it back.
        finalFocus={() => !picked.current}
        className="grid w-fit grid-cols-8 gap-0 p-spacing-8"
      >
        {EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              picked.current = true
              setOpen(false)
              onPick(emoji)
            }}
            className="flex size-[36px] cursor-pointer items-center justify-center rounded-radius-5 text-type-heading-xs hover:bg-surface-raised"
          >
            {emoji}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
