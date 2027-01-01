import { useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'

import { replyAnchorId } from './-lib'

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set by the reply editors: /article/:id says the reply is in. */
    replySubmitted?: boolean
  }
}

/** After either reply editor wrote a reply: open the message's page at that reply. */
export function useOpenSubmittedReply(articleId: string) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  return async (replyId: string | null) => {
    // Dropped, not invalidated: the article page's loader takes cached data even when stale, and
    // the hash needs the new reply to be there.
    queryClient.removeQueries({ queryKey: ['GetArticle', articleId] })
    // The editor's own query is still on screen: refetch it the next time it opens.
    await queryClient.invalidateQueries({
      queryKey: ['GetArticleToReply', articleId],
      refetchType: 'none',
    })
    await navigate({
      to: '/article/$id',
      params: { id: articleId },
      hash: replyId ? replyAnchorId(replyId) : 'replies',
      state: { replySubmitted: true },
      // Back then goes to where the user was before the editor, not to an empty form.
      replace: true,
    })
  }
}
