import type { QueryClient } from '@tanstack/react-query'

/**
 * Called after the logged-in user saves something rumors-api counts as a contribution: a reply, a
 * 補充 or a vote on a reply. Their user page then loads its calendar again. The count is not
 * changed in the cache: only the first vote on a reply adds one, and a page can't tell it from a
 * vote cast again after being taken back.
 */
export function invalidateContributions(
  client: QueryClient,
  userId: string | undefined,
) {
  if (!userId) return
  void client.invalidateQueries({ queryKey: ['GetUserContributions', userId] })
}
