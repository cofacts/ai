---
status: 'proposed'
date: 2026-12-11
decision-makers: YuTin
---

# Send 👍 / 👎 on rumors-api AI replies to rumors-api's Langfuse project, through the BFF

## Context and Problem Statement

`/article/:id` shows rumors-api's AI reply (`Article.aiReplies`) under AI 自動分析, folded once
the message has fact-check replies, as on rumors-site (cofacts/ai#184, PR 4). Penpot `Content/AIAnalysisPanel` draws
👍 / 👎 under it, and rumors-site already has them (`components/AIReplySection/VoteButtons.tsx`).

rumors-site votes from the browser with `LangfuseWeb` and its public key: a `user-feedback` score
on the trace whose id is the `AIReply.id`, in **rumors-api's** Langfuse project. No login is
needed; one page load is one voter (score id `${aiReplyId}__${randomVoterId}`), so voting again
or adding a comment updates the same score.

This repo already sends scores to Langfuse (`src/server/feedbackScores.functions.ts`), but for
the ADK agent's traces, in **this repo's** project, with a secret key and a logged-in user. Those
keys can't score rumors-api's traces. The choice touches the frontend, the BFF and deploy
(`service.template.yaml`, `.github/workflows/deploy.yml`).

## Decision Drivers

- The votes must land on rumors-api's traces, next to the votes rumors-site already collects,
  so the team reads both in one place.
- Keep rumors-site's behaviour (anonymous voting, one voter per page load, optional comment).
- The browser talks only to our BFF (`.env.example`: "all Langfuse traffic is proxied through
  the BFF").
- Hold the fewest secrets possible.
- A deploy without the keys must still work.

## Considered Options

- Proxy through a server function, with only rumors-api's public key (new env vars).
- Call Langfuse from the browser with `LangfuseWeb`, as rumors-site does.
- Reuse this repo's `LANGFUSE_*` keys and `submitFeedbackForTrace`.
- Leave voting out for now.

## Decision Outcome

Chosen option: "proxy through a server function, with only rumors-api's public key", because it
writes to the right project, keeps rumors-site's behaviour, and keeps the browser talking only to
the BFF, without a secret.

`voteAiReply` (`src/routes/article.$id/-related.functions.ts`) posts one `score-create` event
to `${RUMORS_LANGFUSE_BASE_URL}/api/public/ingestion`, authenticated with
`RUMORS_LANGFUSE_PUBLIC_KEY` alone: Langfuse lets a public key create scores and nothing else.
The values are the ones rumors-site uses (`PUBLIC_LANGFUSE_HOST` / `PUBLIC_LANGFUSE_PUBLIC_KEY`)
and are not secret, so the deploy reads them from repo **variables**. When either is empty,
`getArticleRelated` reports `aiReplyVoting: false` and the page leaves the buttons out.

### Consequences

- Good, because votes from the old and the new site sit on the same traces, under the same
  score name and id scheme.
- Good, because no new secret: the key is the one rumors-site already ships to every browser.
- Bad, because anyone can post a score for any AI reply id through the server function, as they
  already can with rumors-site's public key. The validator only checks the shape (vote is 1, -1
  or 0; a short voter id; comment trimmed and capped).
- Bad, because a maintainer must set two repo variables before preview and staging show the
  buttons.

## Confirmation

`src/routes/article.$id/__tests__/related.test.ts` checks the request (URL, public-key-only
auth, score id, name and value), a rejected score, and that nothing is sent without the key.
On a preview with the variables set, a vote shows up on the AI reply's trace in rumors-api's
Langfuse project.

## Pros and Cons of the Options

### Call Langfuse from the browser with `LangfuseWeb`

- Good, because it is exactly rumors-site's code.
- Bad, because the browser would talk to a third service, and the key and host would have to
  reach the client bundle as build-time env.

### Reuse this repo's `LANGFUSE_*` keys

- Good, because nothing new to configure.
- Bad, because those keys belong to the ADK project, where rumors-api's trace ids don't exist:
  the scores would be orphans no one reads.
- Bad, because `submitFeedbackForTrace` needs a login and uses one score per trace, unlike
  rumors-site.

### Leave voting out for now

- Good, because no deploy change.
- Bad, because Penpot draws the buttons and the port list (#184) asks to keep rumors-site's
  voting.

## More Information

- cofacts/ai#184, "PR 4" in the plan and in the 移植清單.
- rumors-site `components/AIReplySection/VoteButtons.tsx`.
- [Langfuse public API: ingestion](https://api.reference.langfuse.com/#tag/ingestion).
