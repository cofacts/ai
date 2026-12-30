---
name: verify-preview
description: >
  Try a pull request on its preview deploy in a browser, post the results and screenshots on the PR,
  then get it reviewed. Use it without being asked once you have opened a PR that changes how the
  app behaves (src/, adk/, dependencies or deploy config), and again after a push that changes it
  further, before calling the PR ready. Not needed for PRs that only touch docs, tests or CI.
---

# Verify a PR on its preview

CI runs the agents with scripted models and renders components, not pages, so a green PR has not
been tried. Any developer can log in to a preview; not everyone can log in to Langfuse. Skip a step
you lack access for, say so on the PR, and go on.

1. **Wait for the preview of the latest commit.** The state must be `success`. With no id, look at
   the commit's Deploy run: wait if it is queued, read its log if it failed. If a newer deploy
   cancelled it, rerun it once no other Deploy run is waiting, or the rerun may cancel that one.

   ```bash
   SHA=$(gh api repos/cofacts/ai/pulls/<N> --jq .head.sha)
   ID=$(gh api "repos/cofacts/ai/deployments?environment=pr-<N>&sha=$SHA" --jq '.[0].id')
   gh api "repos/cofacts/ai/deployments/$ID/statuses" --jq '.[0] | .state, .environment_url'
   ```

2. **Have the developer log in.** Each PR's preview is a separate site with its own login. Open it
   in a browser they can use and let them log in; never handle their credentials. With no such
   browser, check what works logged out.

3. **Try what the PR changes**, and one nearby case it should leave alone.
   - Pages: what to look at is in the `cofacts-frontend` skill, under Verify.
   - Agents: ask real questions in the chat, and rename each conversation to `PR<N>-1`, `PR<N>-2`…
     Clicking a tool call in the chat shows what a sub-agent was asked and what it reported.
     Previews share their conversations with dev.cofacts.ai.
   - Stop before anything is sent to Cofacts (a reply, a vote, a report). If sending is what the
     PR changes, ask the developer first.

4. **Read the trace, if you have Langfuse access**: the tools called, errors, time and cost. The id
   in the chat's `/session/<id>` is also the Langfuse session id:
   `https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/<id>`. Without access,
   still post the link, for those who have it. Whether the cost itself is right is the
   `langfuse-usage-check` skill's job.

5. **Post one comment on the PR**: the commit, each case with its result, trace link and
   what the trace showed (time, cost, errors), screenshots, and what you did not test. This repo is
   public, so keep the conversation list and account details out of the pictures. GitHub's API takes
   no images: attach them in the PR's comment box in a logged-in browser, copy the URLs it inserts,
   clear the box, and post the text with `gh`. If you can't, give the developer the files.

6. **Fix what you found**, then rerun the affected cases and update that comment.

7. **Get a review from someone who did not write the PR.** Use the developer's own review skill if
   they have one (such as `pr-review`), otherwise a fresh agent that gets only the PR link. Handle
   its findings before calling the PR ready.
