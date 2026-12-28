/**
 * 被引用 N 次: how many messages use a reply.
 *
 * rumors-api's `Reply.articleReplies` returns at most 10 links: its search asks Elasticsearch
 * for no `size`, so the default of 10 hits applies, and it filters by status only after that.
 * A reply used by 30 messages therefore shows as used 10 times, or fewer once the DELETED and
 * BLOCKED links among those 10 are dropped.
 *
 * So ask for the links in every status, count the NORMAL ones, and call the count capped when
 * the API returned its maximum: there may be more. 「被引用 N 次以上」 then stays true. Remove
 * this once rumors-api returns the count itself (rumors-api#441).
 */
export const ARTICLE_REPLIES_CAP = 10

/** FactCheckReply's `citationCount` and `citationCountCapped`. */
export function countCitations(
  articleReplies: ReadonlyArray<{ status: string }>,
) {
  return {
    /** The NORMAL links among those returned. */
    citationCount: articleReplies.filter((ar) => ar.status === 'NORMAL').length,
    /** The API returned its maximum, so the real count may be larger. */
    citationCountCapped: articleReplies.length >= ARTICLE_REPLIES_CAP,
  }
}
