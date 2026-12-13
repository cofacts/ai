import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { AdkPart, ChatMessage } from '@/lib/adk'
import { stripUploadPrefix } from '@/lib/adk'
import { MaterialIcon } from '@/components/icons/MaterialIcon'

interface UserMessageProps {
  message: ChatMessage
  /**
   * Offers an edit button, for a message ADK has stored (it has an
   * `eventId`); not for one still being sent.
   */
  onEdit?: (message: ChatMessage) => void
}

/** The text of a message, for putting it back into the input to edit. */
export function messageText(message: ChatMessage) {
  return (message.parts ?? [])
    .map((p) => p.text)
    .filter((t): t is string => !!t)
    .join('\n\n')
}

/** A non-image attachment shown as a labelled file chip. */
export function FileChip({
  name,
  mimeType,
}: {
  name: string
  mimeType?: string | null
}) {
  return (
    <span
      title={name}
      className="inline-flex items-center gap-[6px] max-w-full rounded-radius-10 bg-surface-base border border-border-subtle px-spacing-8 py-spacing-4 text-type-caption text-text-primary"
    >
      <MaterialIcon
        name={
          mimeType?.startsWith('application/pdf')
            ? 'picture_as_pdf'
            : 'description'
        }
        size={24}
        className="text-text-secondary"
      />
      <span className="truncate">{name}</span>
    </span>
  )
}

/** Renders a single attachment part (inline base64 data or a gs:// file reference). */
export function AttachmentPart({ part }: { part: AdkPart }) {
  const inline = part.inlineData
  if (inline) {
    const name = inline.displayName
      ? stripUploadPrefix(inline.displayName)
      : '附件'
    // Other windows get the question of a run in progress without the bytes
    // (the `started` frame drops them), so there's no preview to show yet.
    if (inline.data && inline.mimeType?.startsWith('image/')) {
      return (
        <img
          src={`data:${inline.mimeType};base64,${inline.data}`}
          alt={name}
          className="max-w-full max-h-[256px] rounded-radius-10 border border-border-subtle"
        />
      )
    }
    return <FileChip name={name} mimeType={inline.mimeType} />
  }

  // History reload: SaveFilesAsArtifactsPlugin replaced inline data with a
  // gs:// fileData reference that can't be previewed in the browser.
  const file = part.fileData
  if (file?.fileUri) {
    return (
      <FileChip
        name={
          file.displayName
            ? stripUploadPrefix(file.displayName)
            : (file.fileUri.split('/').pop() ?? '附件')
        }
        mimeType={file.mimeType}
      />
    )
  }
  return null
}

export function UserMessage({ message, onEdit }: UserMessageProps) {
  return (
    <div className="group flex flex-col items-end">
      <div className="flex items-start justify-end gap-spacing-4 w-full">
        {onEdit && message.eventId && (
          <button
            type="button"
            onClick={() => onEdit(message)}
            aria-label="編輯這則訊息"
            title="編輯這則訊息"
            // Shown on hover, on keyboard focus, and always on touch screens.
            className="shrink-0 mt-spacing-8 p-spacing-4 rounded-radius-10 text-text-tertiary hover:bg-surface-raised hover:text-text-primary transition-opacity opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          >
            <MaterialIcon name="edit" size={24} />
          </button>
        )}
        <div className="bg-surface-raised p-spacing-16 rounded-radius-10 rounded-tr-none max-w-[85%] md:max-w-[70%] text-text-primary border border-border-subtle shadow-btn-shadow flex flex-col gap-spacing-8">
          {message.parts?.map((part, i) => {
            if (part.text) {
              return (
                <div key={i} className="prose prose-sm max-w-none prose-p:my-0">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {part.text}
                  </ReactMarkdown>
                </div>
              )
            }
            if (part.inlineData || part.fileData) {
              return <AttachmentPart key={i} part={part} />
            }
            return null
          })}
        </div>
      </div>
      <span className="text-type-caption text-text-secondary mt-spacing-4 mr-spacing-4">
        使用者輸入
      </span>
    </div>
  )
}
