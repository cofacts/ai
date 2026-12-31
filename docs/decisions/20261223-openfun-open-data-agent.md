---
status: 'proposed'
date: 2026-12-23
decision-makers: [MrOrz]
consulted:
informed:
---

# Look up Taiwanese public records with an agent of its own, over OpenFun's REST API

## Context and Problem Statement

Some claims turn on a Taiwanese public record: whose 統一編號 this is, how many votes a candidate
got, whether a bill was ever proposed. The investigator can only search Google, which does not
index most of these databases. [歐噴資料庫](https://data.openfun.tw) (OpenFun) gathers them behind
one API, and earlier fact-checks done with Claude Opus outside cofacts.ai already used it, always
through REST: Legislative Yuan records, procurement, candidates and judgments.

[cofacts/ai#258](https://github.com/cofacts/ai/issues/258) asked for the investigator to use
OpenFun through its new MCP server. This record explains why
[cofacts/ai#261](https://github.com/cofacts/ai/pull/261) does neither.

Scope: a new ADK agent (`ai_open_data`) and its tool, what the verifier receives from it, a view
in the chat drawer, and one more secret (`OPENFUN_TOKEN`) in deployment. Without the secret the
agent is not mounted.

### Langfuse evidence

All from the `preview` environment on 2026-12-23. The table under "Which model" links the rest.

- [Twenty unrelated sources — `be93d992`](https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/be93d992-1031-41c2-ad28-7e92353dc2f7) —
  our tool description told the model to quote every search term. The Legislative Yuan's guide asks
  for that; procurement's does not, and there a quoted company name matches every tender. The answer
  was right but its sources were other companies' tenders. Led to listing only the record pages that
  the report links, and to giving no advice of our own on how to search.
- [Retries on an ignored range — `585ec6f7`](https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/585ec6f7-773f-4c9c-a7c1-73d98ac09d7e) —
  OpenFun's aggregation ignores a condition such as 資本額 ≥ 1 億. The check after the call caught
  it, but the model kept retrying: five of its six aggregations failed. One of the reasons to stop
  wrapping OpenFun's endpoints in tools of our own.
- [A company that seemed not to exist — `a56da6e4`](https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/a56da6e4-e660-4bd1-a11b-fddb8335b581) —
  the agent searched within the field 營業人名稱, which finds only the complete name, so
  台灣積體電路製造 returned zero records. The dataset's guide says to use a general search for names.
  Shows why the agent has to follow the guide: our code does not repeat such rules.

## Decision Drivers

- **A wrong query looks like a right one.** OpenFun ignores a condition it does not know and
  answers with the whole table, often without a warning: an aggregation with a misspelt filter
  returned a count over 1.73 million rows. Some errors arrive as an HTML page with HTTP 200.
- **OpenFun changes its interface.** It documents that interface for LLMs, in `llms.txt` and a
  guide per dataset. A copy of it in our code or prompts breaks when they change it. Within a week
  of our first version, the Legislative Yuan API began to reject conditions it does not know.
- **The answers are long.** One can be 30 KB or more, and a dataset guide up to 25K characters.
- **The token must not leave OpenFun.** The model picks the address of a call, and what it
  reads includes messages anyone can submit to Cofacts.
- **The verifier must be able to check the finding** without trusting the model that reported it
  ([source-integrity contract](20260515-agent-source-integrity-contract.md)).

## Considered Options

**Where the lookup happens**

- Tools on `ai_investigator`, as #258 proposed.
- An agent of its own that the writer calls. _Chosen._

**How it reaches OpenFun**

- OpenFun's MCP server, through ADK's `McpToolset` or the `mcp` SDK.
- OpenFun's REST API, through four tools of our own (search, read a guide, query or count records,
  call a dataset's own API), which compared OpenFun's answers to catch a condition it ignored.
- OpenFun's REST API, through one tool that requests any of its addresses. _Chosen._

**Who knows how to query a dataset**

- Our prompt and code: common datasets, search syntax, search tips, which fields hold a record's
  page (the first versions of #261).
- OpenFun's own documents, which the agent reads on each request. _Chosen._

**How the token is contained**

- List every API host.
- Allow OpenFun's domains by suffix. _Chosen._

**Which model**

- Gemini 3 Flash, like the verifier (the first version of #261).
- Claude Haiku 5.5, like the writer. _Chosen._

**Calculations on the records**

- ADK's Environment Toolset, so that the agent can run code on what it fetched.
- None for now; use OpenFun's own aggregation. _Chosen._

## Decision Outcome

Chosen: `ai_open_data`, a separate agent on Claude Haiku 5.5 with one tool that sends a request to
OpenFun and cuts a long answer into parts. [`../index.md`](../index.md) describes how it works now.

- **Separate agent.** `google_search` cannot share an agent with function tools, the
  investigator's callback expects grounding metadata, and OpenFun's answers would crowd out its
  search results. The writer sees only the report.
- **REST.** We first built it on the MCP server. Its answers still had to be cut and recorded for the
  verifier, so MCP was only one more hop and one more dependency. ADK's `McpToolset` also closes a
  shared connection when one `AgentTool` call ends, while another may still be using it.
- **One tool.** OpenFun writes its documents for coding agents, which use curl for everything: the
  documents, the search and the data. With four tools, the model had to take an example address of a
  guide apart into our arguments, and it picked the wrong tool or passed only a path. With one, it
  does what the guide shows. Reading on in a long answer takes the place of a coding agent's file
  tools. The wrapping was also most of an 880-line module that knew OpenFun's endpoints and answers;
  the rest is 300 lines.
- **OpenFun's documents.** The agent starts with `llms.txt`, then reads the guide of the dataset it
  picks. Neither the prompt nor the tool's description adds search tips, not even plausible ones: a
  tip that is right for one dataset is wrong for another. A link to a record's page stays in the
  report if its address is in an answer, or is one the guide gives with values of an answer filled
  in.
- **Token.** Requests go only to `*.openfun.tw`, `*.openfun.app` and `*.govapi.tw`, over https and
  without following redirects. On the website, `*.openfun.tw`, only GET is allowed, and not the
  account and sign-in pages.
- **Verification.** Code, not the model, builds `sources` and `query_records` (each query with the
  data it returned). Citing the result to the verifier appends the records, so the verifier checks
  claims against the data. The writer's model never sees them.
- **No calculator.** Nothing in the trials needed one. The toolset's local environment also
  inherits the process environment, secrets included. If a real case needs it, a read-only
  query tool over the fetched rows is a smaller step.

### Which model

The same six questions, one run each. Both models got every one right.

| Question                          | Gemini 3 Flash: `open_data` / whole session | Claude Haiku 5.5: `open_data` / whole session |
| --------------------------------- | ------------------------------------------- | --------------------------------------------- |
| A company's tenders               | 20 s, $0.021 / [66 s, $0.038][g-tender]     | 16 s, $0.005 / [50 s, $0.020][h-tender]       |
| Judgments that mention Cofacts    | 17 s, $0.015 / [53 s, $0.042][g-judgment]   | 12 s, $0.002 / [34 s, $0.017][h-judgment]     |
| Refugee-act bills \*              | 52 s, $0.054 / [102 s, $0.086][g-bill]      | 20 s, $0.008 / [109 s, $0.054][h-bill]        |
| Taipei companies above NT$100M \* | 127 s, $0.126 / [291 s, $0.203][g-capital]  | 11 s, $0.002 / [184 s, $0.076][h-capital]     |
| Votes for the Taichung mayor \*   | 39 s, $0.030 / [76 s, $0.047][g-votes]      | 13 s, $0.003 / [43 s, $0.025][h-votes]        |
| Whose 統一編號 this is \*         | 33 s, $0.045 / [66 s, $0.056][g-company]    | 11 s, $0.003 / [49 s, $0.014][h-company]      |

\* The Gemini run used an earlier revision of the tools, so only the first two rows compare the
model alone. All of these runs still had a separate tool for counts; the
[trials after merging it](https://github.com/cofacts/ai/pull/261#issuecomment-7962007882) are on
the pull request.

Six questions do not show which model is more accurate. They show that Haiku is good enough, and
cheaper: its `open_data` calls cost 13% and 22% of Gemini's, before rounding, in the two like-for-like rows. The agent
needs neither Google Search nor media, which keep the investigator and the verifier on Gemini. A request
over 100K input tokens costs five times as much per token on Haiku, which is still no more per
input token than Gemini 3 Flash.

[g-tender]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/9cb8d93a-a33f-4d15-8342-db43a1d5b382
[h-tender]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/d4115122-ba1a-477a-96a2-13e2ab3daab5
[g-judgment]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/fbe84a92-c742-4e66-bd1e-5e6615c1e90b
[h-judgment]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/83f11fda-c2c9-4ef6-8a9b-9eda1cc9b6e8
[g-bill]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/5f8393e2-23e1-44bb-a67c-b9b0120c7fd7
[h-bill]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/cf70af06-fd50-4912-9a31-1dedc6de909d
[g-capital]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/585ec6f7-773f-4c9c-a7c1-73d98ac09d7e
[h-capital]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/b8d9235a-b7a0-4e75-9203-d2ff03adda1d
[g-votes]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/9e33fcfc-7993-4e59-ba3c-de0e7e24dfe8
[h-votes]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/da0a8ae9-6339-4611-8bef-697d62e78938
[g-company]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/15ba471f-fd33-4027-b962-a12566d27a93
[h-company]: https://langfuse.cofacts.tw/project/cmm0emerr0001qi07eugd0760/sessions/a56da6e4-e660-4bd1-a11b-fddb8335b581

### Consequences

- Good, because claims about public records can be checked against the record itself.
- Good, because the investigator and its prompt are unchanged.
- Good, because a dataset OpenFun adds or changes needs no change here.
- Bad, because every request spends a call on reading `llms.txt`, and the documents also have parts
  for other programs, such as how to sign in.
- Bad, because nothing but the models notices a condition that OpenFun ignored. On 2026-12-31 it
  still answered with the whole table, without a warning, when a condition compared a text field
  exactly or an aggregation had a range. The four tools noted these. Procurement matches every tender
  when a company name is quoted, which its guide does not say.
- Bad, because the warning on a report without data only covers a lookup that got no data at all; a
  search that found datasets counts as data.
- Bad, because many sources can only link to the dataset's page, not to the exact record.
- Bad, because cross-checking a record against other sources can still take minutes.
- Bad, because `OPENFUN_TOKEN` is set in two places: a GitHub secret for Cloud Run, and the
  environment of production's `adk` container.

## Confirmation

- `test_open_data.py` checks the requests we send against canned OpenFun answers, and that an
  address outside the allowed domains gets no request.
- `test_open_data_round_trip.py` runs writer → `open_data` → verifier with scripted models: only
  the verifier receives the records, and the pages in `sources` are in the tool results or follow from them.
- The preview trials are in
  [this comment on #261](https://github.com/cofacts/ai/pull/261#issuecomment-7962007882).

## More Information

- Builds on [`20260722-subagent-context-citations`](20260722-subagent-context-citations.md) and
  [`20261021-writer-on-claude-haiku`](20261021-writer-on-claude-haiku.md), whose request
  preparation (prompt caching, unescaped tool results) this agent reuses.
- Earlier study of the idea: cofacts/kb
  `src/research/cofacts.ai/OpenFun 資料 Subagent：可行性與必要性研究.md`.
- Revisit the MCP choice if OpenFun's server starts to reject conditions it does not know.
