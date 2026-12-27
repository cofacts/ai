import React, { useEffect, useRef } from 'react'
import { UserMessage } from './UserMessage'
import { AgentMessage } from './AgentMessage'
import { FeedbackButtons } from './FeedbackButtons'
import { ChatInput } from './ChatInput'
import styles from './ChatArea.module.css'
import type { ChatMessage } from '@/lib/adk'

/** How close to the end still counts as being there. */
const NEAR_BOTTOM_PX = 48

interface ChatAreaProps {
  messages: Array<ChatMessage>
  isStreaming: boolean
  /** Stop was pressed and the run hasn't ended yet. */
  isStopping?: boolean
  onSendMessage: (text: string, files: Array<File>) => void | Promise<boolean>
  onStop?: () => void
  sessionId?: string
  /** Goes up each time the last question is asked again, to scroll to it. */
  retryCount?: number
  focusedToolCallId?: string | null
  onToolBadgeClick?: (id: string) => void
}

export function ChatArea({
  messages,
  isStreaming,
  isStopping,
  onSendMessage,
  onStop,
  sessionId,
  retryCount,
  focusedToolCallId,
  onToolBadgeClick,
}: ChatAreaProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  // Follow new output, unless the reader scrolled up to read something.
  const following = useRef(true)
  const lastScrollTop = useRef(0)

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget
    const toEnd = scrollHeight - scrollTop - clientHeight
    if (scrollTop < lastScrollTop.current && toEnd > 1) {
      // Even a few pixels up, or the next update would undo a slow scroll.
      // Content that gets shorter also lowers scrollTop, but stays at the end.
      following.current = false
    } else if (toEnd < NEAR_BOTTOM_PX) {
      following.current = true
    }
    // Otherwise unchanged: output that arrives between our own scroll and this
    // event also leaves the end out of reach.
    lastScrollTop.current = scrollTop
  }

  // Before the effect below, so that another session opens at its end and a
  // question asked again is in view.
  useEffect(() => {
    following.current = true
    lastScrollTop.current = 0
  }, [sessionId, retryCount])

  useEffect(() => {
    if (scrollRef.current && following.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, sessionId])

  const handleSend = (text: string, files: Array<File>) => {
    following.current = true
    return onSendMessage(text, files)
  }

  return (
    <>
      {/* Messages area */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-spacing-16 md:p-spacing-24 [scrollbar-gutter:stable] pb-0"
      >
        {messages.map((msg, index) => {
          const prevMsg = messages[index - 1] as ChatMessage | undefined
          const nextMsg = messages[index + 1] as ChatMessage | undefined

          return (
            <React.Fragment key={msg.id}>
              {msg.author === 'user' ? (
                <UserMessage message={msg} />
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

        {/* Extra space at the bottom */}
        <div className="h-spacing-16" />
      </div>

      {/* Input area */}
      <ChatInput
        onSend={handleSend}
        onStop={onStop}
        isStreaming={isStreaming}
        isStopping={isStopping}
        key={sessionId} // Reset input when session changes
        sessionId={sessionId}
      />
    </>
  )
}
