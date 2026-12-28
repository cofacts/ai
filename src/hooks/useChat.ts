import { useCallback, useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ChatSessionState } from '@/lib/chatCache'
import {
  INITIAL_CHAT_STATE,
  chatCacheKey,
  connectSessionEvents,
  retryInterruptedTurn,
  sendChatMessage,
  stopRun,
} from '@/lib/chatCache'
import { readDraftEdit, readSubmittedReply } from '@/hooks/useDraftEdit'
import {
  draftFieldsEqual,
  draftFieldsFromArgs,
  lookedUpArticles,
} from '@/lib/factCheckDraft'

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
   *
   * If the user has unsent edits to the latest draft, they go along with the message so the AI
   * revises from the user's version (see `factCheckDraft.ts`). "Unsent" means different from
   * what was last sent for that draft, or from the AI's version if nothing was. The edits stay
   * in storage: if the message never reaches ADK, a reload still has them.
   */
  const sendMessage = useCallback(
    (text: string, files: Array<File> = []) => {
      const state = queryClient.getQueryData<ChatSessionState>(
        chatCacheKey(sessionId),
      )
      const draftId = state?.lastReplyDraftId
      const draft = draftId ? state.toolInvocations[draftId] : undefined
      let editedDraft
      // A submitted draft is done: its fields are what went to Cofacts, not a revision request.
      if (
        draftId &&
        draft?.name === 'draft_factcheck_response' &&
        !readSubmittedReply(queryClient, sessionId, draftId)
      ) {
        const edit = readDraftEdit(queryClient, sessionId, draftId)
        const base =
          state.sentDraftEdits[draftId] ?? draftFieldsFromArgs(draft.args)
        if (edit && !draftFieldsEqual(edit, base)) {
          editedDraft = { draftId, fields: edit }
        }
      }
      return sendChatMessage(queryClient, sessionId, text, files, editedDraft)
    },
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
    void stopRun(queryClient, sessionId)
  }, [queryClient, sessionId])

  const articles = useMemo(
    () => lookedUpArticles(data.toolInvocations),
    [data.toolInvocations],
  )

  return {
    messages: data.messages,
    isStreaming: data.isStreaming,
    isStopping: data.stopping,
    error,
    notice: data.notice,
    interrupted: data.interrupted,
    toolInvocations: data.toolInvocations,
    lastReplyDraftId: data.lastReplyDraftId,
    sentDraftEdits: data.sentDraftEdits,
    articles,
    sendMessage,
    retry,
    stopGeneration,
  }
}
