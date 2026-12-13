import type { PendingItem } from '@/lib/runsApi'
import { pendingText } from '@/lib/chatCache'
import { Button } from '@/components/ui/button'

interface PendingMessageProps {
  item: PendingItem
  /** Takes the message back into the input. */
  onEdit: (item: PendingItem) => void
  /** Takes the message back and drops it. */
  onDelete: (item: PendingItem) => void
}

/**
 * A message sent while the AI was still working: shown muted below the
 * thinking indicator until the run takes it in (then it becomes a normal
 * user message).
 */
export function PendingMessage({
  item,
  onEdit,
  onDelete,
}: PendingMessageProps) {
  return (
    <div
      className="flex flex-col items-end mt-spacing-8"
      data-pending-id={item.id}
    >
      <div className="bg-surface-base p-spacing-16 rounded-radius-10 rounded-tr-none max-w-[85%] md:max-w-[70%] text-text-secondary border border-dashed border-border-subtle whitespace-pre-wrap break-words text-type-body-s">
        {pendingText(item)}
      </div>
      <div className="flex items-center gap-spacing-8 mt-spacing-4 mr-spacing-4">
        <span className="text-type-caption text-text-secondary">等待送出</span>
        <Button
          variant="outline"
          size="sm"
          iconStart="edit"
          aria-label="編輯等待送出的訊息"
          onClick={() => onEdit(item)}
        >
          編輯
        </Button>
        <Button
          variant="outline"
          size="sm"
          iconStart="delete"
          aria-label="刪除等待送出的訊息"
          onClick={() => onDelete(item)}
        >
          刪除
        </Button>
      </div>
    </div>
  )
}
