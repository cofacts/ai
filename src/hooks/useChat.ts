import { useCallback, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ChatSessionState } from '@/lib/chatCache'
import type { Attachment } from '@/lib/runsApi'
import {
  INITIAL_CHAT_STATE,
  chatCacheKey,
  connectSessionEvents,
  editAndRewind,
  retryInterruptedTurn,
  sendChatMessage,
  stopRun,
  withdrawPending,
} from '@/lib/chatCache'

interface UseChatOptions {
  sessionId: string
}

/**
 * React hook for accessing the global chat state managed by TanStack Query.
 */
export function useChat({ sessionId }: UseChatOptions) {
  const queryClient = useQueryClient()
  const queryKey = chatCacheKey(sessionId)

  // Subscribe to the global store via TanStack Query
  // The cache is filled by the session's live feed (below), or already by
  // the landing page's send; the query only subscribes to it.
  const { data = INITIAL_CHAT_STATE, error: queryError } =
    useQuery<ChatSessionState>({
      queryKey,
      queryFn: () => INITIAL_CHAT_STATE,
      staleTime: Infinity,
      gcTime: Infinity,
      refetchOnWindowFocus: false,
      retry: false,
    })

  // One live feed per session while anything shows it: the stored events,
  // then every run as it happens, including ones started in other windows.
  useEffect(() => {
    if (!sessionId) return
    return connectSessionEvents(queryClient, sessionId)
  }, [queryClient, sessionId])

  // Combine query error with state error if needed
  const error =
    data.error || (queryError instanceof Error ? queryError.message : null)

  /**
   * Send a new user message and start the run. Resolves to false when it
   * wasn't sent (another window's run holds the session).
   */
  const sendMessage = useCallback(
    (text: string, files: Array<Attachment> = []) =>
      sendChatMessage(queryClient, sessionId, text, files),
    [queryClient, sessionId],
  )

  /**
   * Replace the user message `eventId` with `text` and run again from there;
   * what came after it is dropped. Resolves to false when nothing was sent.
   */
  const editMessage = useCallback(
    (eventId: string, text: string) =>
      editAndRewind(queryClient, sessionId, eventId, text),
    [queryClient, sessionId],
  )

  /** Ask the last question again after an interrupted turn. */
  const retry = useCallback(
    () => retryInterruptedTurn(queryClient, sessionId),
    [queryClient, sessionId],
  )

  /**
   * Stop generation for this session.
   */
  const stopGeneration = useCallback(() => {
    void stopRun(sessionId)
  }, [sessionId])

  /**
   * Take a message waiting for the run back. Resolves to its text and files for
   * the input, or null when the run already has it (the notice says so).
   */
  const withdraw = useCallback(
    (id: string) => withdrawPending(queryClient, sessionId, id),
    [queryClient, sessionId],
  )

  /** Take a waiting message back and drop it. */
  const deletePending = useCallback(
    async (id: string) => {
      await withdrawPending(queryClient, sessionId, id)
    },
    [queryClient, sessionId],
  )

  return {
    messages: data.messages,
    isStreaming: data.isStreaming,
    pending: data.pending,
    uploading: data.uploading,
    error,
    notice: data.notice,
    interrupted: data.interrupted,
    toolInvocations: data.toolInvocations,
    lastReplyDraftId: data.lastReplyDraftId,
    sendMessage,
    editMessage,
    retry,
    stopGeneration,
    withdrawPending: withdraw,
    deletePending,
  }
}
