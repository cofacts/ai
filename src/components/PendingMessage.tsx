import { useEffect, useState } from 'react'
import type { PendingItem } from '@/lib/runsApi'
import { pendingText } from '@/lib/chatCache'
import { stripUploadPrefix } from '@/lib/adk'
import { Button } from '@/components/ui/button'
import { AttachmentPart, FileChip } from '@/components/UserMessage'

/** A file this window picked: an image shows itself, anything else a chip. */
function LocalFile({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null)
  const isImage = file.type.startsWith('image/')
  useEffect(() => {
    if (!isImage || typeof URL.createObjectURL !== 'function') return
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, isImage])
  if (isImage && url) {
    return (
      <img
        src={url}
        alt={file.name}
        className="max-w-full max-h-[256px] rounded-radius-10 border border-border-subtle"
      />
    )
  }
  return <FileChip name={file.name} mimeType={file.type} />
}

const bubble =
  'bg-surface-base p-spacing-16 rounded-radius-10 rounded-tr-none max-w-[85%] md:max-w-[70%] text-text-secondary border border-dashed border-border-subtle break-words text-type-body-s flex flex-col gap-spacing-8'

interface PendingMessageProps {
  item: PendingItem
  /**
   * The files this window sent with the message, shown with previews.
   * Without them (another window sent it), the item's own file parts show.
   */
  files?: Array<File>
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
  files,
  onEdit,
  onDelete,
}: PendingMessageProps) {
  const text = pendingText(item)
  return (
    <div
      className="flex flex-col items-end mt-spacing-8"
      data-pending-id={item.id}
    >
      <div className={bubble}>
        {text && <div className="whitespace-pre-wrap">{text}</div>}
        {files
          ? files.map((file, i) => <LocalFile key={i} file={file} />)
          : item.parts.map((part, i) =>
              part.fileData || part.inlineData ? (
                <AttachmentPart key={i} part={part} />
              ) : null,
            )}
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

/**
 * This window's message while its files go up to the server: it shows what
 * was sent, with previews, until the server's queue item replaces it.
 */
export function UploadingMessage({
  text,
  attachments,
}: {
  text: string
  attachments: Array<File | { name: string; mimeType: string }>
}) {
  return (
    <div className="flex flex-col items-end mt-spacing-8" data-uploading>
      <div className={bubble}>
        {text && <div className="whitespace-pre-wrap">{text}</div>}
        {attachments.map((a, i) =>
          a instanceof File ? (
            <LocalFile key={i} file={a} />
          ) : (
            <FileChip
              key={i}
              name={stripUploadPrefix(a.name)}
              mimeType={a.mimeType}
            />
          ),
        )}
      </div>
      <div className="mt-spacing-4 mr-spacing-4">
        <span role="status" className="text-type-caption text-text-secondary">
          上傳中
        </span>
      </div>
    </div>
  )
}
