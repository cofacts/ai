import React, { useCallback, useEffect, useRef, useState } from 'react'
import { UserMessage, messageText } from './UserMessage'
import { AgentMessage } from './AgentMessage'
import { FeedbackButtons } from './FeedbackButtons'
import { ChatInput } from './ChatInput'
import { PendingMessage, UploadingMessage } from './PendingMessage'
import styles from './ChatArea.module.css'
import type { EditingMessage } from './ChatInput'
import type { ChatMessage } from '@/lib/adk'
import type { Attachment, PendingItem } from '@/lib/runsApi'
import type { UploadingItem, WithdrawnMessage } from '@/lib/chatCache'
import { ownFilesOf } from '@/lib/chatCache'

interface ChatAreaProps {
  messages: Array<ChatMessage>
  isStreaming: boolean
  onSendMessage: (
    text: string,
    files: Array<Attachment>,
  ) => void | Promise<boolean>
  onStop?: () => void
  /**
   * Replaces the user message `eventId` (see editAndRewind). Resolves to
   * false when nothing was sent. Without it, messages can't be edited.
   */
  onEditMessage?: (eventId: string, text: string) => Promise<boolean>
  /** Messages sent while the run went, waiting for it to take them in. */
  pending?: Array<PendingItem>
  /** Messages of this window whose files are still going up. */
  uploading?: Array<UploadingItem>
  /**
   * Takes a waiting message back; resolves to its text and files, or null
   * when the run already has it.
   */
  onWithdrawPending?: (id: string) => Promise<WithdrawnMessage | null>
  /** Takes a waiting message back and drops it. */
  onDeletePending?: (id: string) => Promise<void>
  sessionId?: string
  focusedToolCallId?: string | null
  onToolBadgeClick?: (id: string) => void
}

export function ChatArea({
  messages,
  isStreaming,
  onSendMessage,
  onStop,
  onEditMessage,
  pending = [],
  uploading = [],
  onWithdrawPending,
  onDeletePending,
  sessionId,
  focusedToolCallId,
  onToolBadgeClick,
}: ChatAreaProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState<EditingMessage | null>(null)

  const startEdit = useCallback((message: ChatMessage) => {
    if (!message.eventId) return
    setEditing({
      eventId: message.eventId,
      text: messageText(message),
      attachments: (message.parts ?? []).filter((p) => p.fileData),
    })
  }, [])

  const confirmEdit = useCallback(
    async (text: string) => {
      if (!editing || !onEditMessage) return false
      const sent = await onEditMessage(editing.eventId, text)
      if (sent) setEditing(null)
      return sent
    },
    [editing, onEditMessage],
  )

  // A withdrawn message on its way into the input (see ChatInput `prefill`).
  const [prefill, setPrefill] = useState<{
    text: string
    attachments: Array<Attachment>
    nonce: number
  } | null>(null)
  const recall = useCallback(
    async (id: string) => {
      const taken = await onWithdrawPending?.(id)
      if (taken && (taken.text || taken.attachments.length > 0)) {
        setPrefill((prev) => ({ ...taken, nonce: (prev?.nonce ?? 0) + 1 }))
      }
    },
    [onWithdrawPending],
  )
  const recallLast = useCallback(() => {
    const last = pending.at(-1)
    if (last) void recall(last.id)
  }, [pending, recall])

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, pending.length, uploading.length])

  return (
    <>
      {/* Messages area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-spacing-16 md:p-spacing-24 [scrollbar-gutter:stable] pb-0"
      >
        {messages.map((msg, index) => {
          const prevMsg = messages[index - 1] as ChatMessage | undefined
          const nextMsg = messages[index + 1] as ChatMessage | undefined

          return (
            <React.Fragment key={msg.id}>
              {msg.author === 'user' ? (
                <UserMessage
                  message={msg}
                  onEdit={onEditMessage ? startEdit : undefined}
                />
              ) : (
                <AgentMessage
                  message={msg}
                  showAvatar={msg.author !== prevMsg?.author}
                  focusedToolCallId={focusedToolCallId}
                  onToolBadgeClick={onToolBadgeClick}
                />
              )}
              {
                /* Show thumbs up/down when all below are true:
                - Message has trace id
                - Message is not streaming
                - Next message has different trace id or doesn't exist
              */
                msg.langfuseTraceId &&
                  !msg.isStreaming &&
                  (!nextMsg?.langfuseTraceId ||
                    msg.langfuseTraceId !== nextMsg.langfuseTraceId) && (
                    <FeedbackButtons traceId={msg.langfuseTraceId} />
                  )
              }
            </React.Fragment>
          )
        })}

        {isStreaming && (
          <p className="flex items-center gap-spacing-8 text-text-tertiary mt-spacing-8">
            正在思考中
            <span className={`${styles.typing} ml-spacing-4`}>
              <span />
              <span />
              <span />
            </span>
          </p>
        )}

        {pending.map((item) => (
          <PendingMessage
            key={item.id}
            item={item}
            files={ownFilesOf(sessionId ?? '', item.id)}
            onEdit={(i) => void recall(i.id)}
            onDelete={(i) => void onDeletePending?.(i.id)}
          />
        ))}

        {uploading.map((u) => (
          <UploadingMessage
            key={u.id}
            text={u.text}
            attachments={u.attachments}
          />
        ))}

        {/* Extra space at the bottom */}
        <div className="h-spacing-16" />
      </div>

      {/* Input area */}
      <ChatInput
        onSend={onSendMessage}
        onStop={onStop}
        isStreaming={isStreaming}
        key={sessionId} // Reset input when session changes
        sessionId={sessionId}
        editing={editing}
        onCancelEdit={() => setEditing(null)}
        onConfirmEdit={confirmEdit}
        prefill={prefill}
        onRecallPending={pending.length > 0 ? recallLast : undefined}
      />
    </>
  )
}
