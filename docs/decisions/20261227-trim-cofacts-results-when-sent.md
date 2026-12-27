---
status: proposed
date: 2026-12-27
---

# Cut large Cofacts results when they are sent to a model, not when they are stored

## Context and Problem Statement

One `search_cofacts_database` call could return hundreds of thousands of characters. In production
session `5c9ea343` two of them added about 1.3 MB to the writer's history in one turn, and Claude
refused the request: 1,281,447 tokens against a limit of 1,000,000. The results stay in the
session's events, so every later turn failed the same way and the session could not be used again
([#212](https://github.com/cofacts/ai/issues/212), which holds the traces).

Measured on 2026-12-27 against the public API, five searches with `limit: 20` returned 282K–831K
characters. About half was `relatedArticles`: ten similar messages, with their replies, for every
match. Most of the rest was the page text in `hyperlinks[].summary`.

How do we keep these results small without losing data that something else needs?

## Decision Drivers

- A session that already holds oversized results should work again.
- `archived_pages.py` reads the full `hyperlinks[].summary` from the stored events, for the
  verifier to fall back to when a page can't be fetched.
- The writer must still see every match, and know when a text was cut.
- Every request must send the same prefix, or prompt caching stops paying off.

## Considered Options

- Cut when a result is put into a model's request, and leave the stored event whole.
- Cut inside the tool, so that the stored event is small too.
- Only lower the maximum `limit`.

## Decision Outcome

Chosen option: "cut when a result is put into a model's request", because it is the only one that
repairs existing sessions, and it leaves the archived-page fallback alone.

`trim_cofacts_result` (`adk/cofacts_ai/cofacts_results.py`) is called where a result is read:
`writer_request.py` for the writer, and `writer_citations.py` when a search is quoted to a
sub-agent.

- **Search results** aim for 40,000 characters. Each article gets an equal share, and what short
  articles leave over goes to the longer ones, so one huge article can't crowd out the rest. Daily
  `stats` become totals.
- **A single article** is cut only above 100,000 characters. Of the ten most reported articles,
  seven are larger, because of hundreds of short reply requests. So long lists are cut first, and
  the message and its replies stay whole for as long as possible.
- Prose and lists are cut; ids, URLs and dates are not. Every cut says how much is shown, and a
  search tells the writer to read an article with `get_single_cofacts_article`.

Two things did change in the tool, because nothing reads them from a search: it no longer asks for
`relatedArticles` (`get_single_cofacts_article` still does), and `limit` is at most 20.

### Consequences

- Good, because the same five searches now reach the writer as 39K–49K characters, with all 20
  articles in each.
- Good, because the page text the verifier falls back to is still whole.
- Bad, because the writer may need one more call to read an article in full.
- Bad, because the sessions database still stores the whole results.
- Bad, because this limits each result, not the whole conversation: a session with very many
  searches, or about ten very large articles, can still reach the limit.

## Confirmation

`test_cofacts_results.py` covers the budgets, that every article is kept, that URLs and the stored
response are untouched, and a request that holds two oversized searches as in #212.

## More Information

- Closes the follow-up "trim `search_cofacts_database` output" in
  [`20261021-writer-on-claude-haiku`](20261021-writer-on-claude-haiku.md).
- The fallback it protects is described in
  [`20260722-url-resolver-verifier-prefetch`](20260722-url-resolver-verifier-prefetch.md).
