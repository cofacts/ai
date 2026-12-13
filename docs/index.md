# Cofacts.ai — architecture overview

Cofacts.ai is a chat-based AI assistant for **collaborative fact-checking**. It helps human
fact-checkers (it does not replace them) triage suspicious messages reported to Cofacts,
research and verify claims, and draft fact-check replies. It builds on the existing Cofacts
`rumors-api` (article data + OAuth login), Google Gemini and Anthropic Claude via Vertex AI
(the agents), and Langfuse (observability + feedback).

This page is the **current-state overview**. The _why_ behind each choice lives in
[`decisions/`](decisions/index.md) as MADRs — this page links out to them rather than
repeating them. See [`AGENTS.md`](../AGENTS.md) for how to keep both up to date.

## Two services

```mermaid
flowchart LR
    B[Browser · React UI] -->|HttpOnly cookie| BFF[BFF / SSR server · TanStack Start + Nitro]
    BFF -->|openapi-fetch + /run_sse · Bearer token| ADK[ADK agent backend · Python · Google ADK]
    BFF -->|GraphQL · Bearer token| API[(rumors-api)]
    ADK -->|GraphQL tools · Bearer token| API
    ADK --> GEM[Gemini + Claude · Vertex AI]
    ADK --> VIS[Google Vision]
    ADK -->|gRPC · internal only| UR[url-resolver]
    ADK --> LF[Langfuse]
    BFF -->|run registry| R[(Redis)]
```

1. **Frontend + BFF** — a TanStack Start (React / Vite / Nitro) app at the repo root
   (`src/`). The browser talks _only_ to the BFF (server functions + `/api/*` routes). Auth
   is an HttpOnly `cofacts_session` cookie — the JWT never reaches browser JavaScript. The
   BFF proxies to the ADK backend and to `rumors-api`.
   → decision: [BFF auth](decisions/20260509-bff-auth-httponly-cookie.md).

   It serves two entry points. `/` is the chat: a session with the multi-agent system below.
   **`/report`** is a form that talks to `rumors-api` directly and never touches the agents —
   paste the link to a circulating message, see whether Cofacts already has it, add a +1 or file
   it, then open a chat about the resulting article if you want one.
   → decision: [Report through a URL-only form](decisions/20260905-report-form-page.md).

2. **ADK agent backend** — a self-contained Python Google-ADK project under `adk/` (its own
   `pyproject.toml` / `Dockerfile`). A hierarchical multi-agent system (see below).

## How it starts

- **Dev:** `pnpm dev` runs both services with `concurrently` — the UI+BFF via `vite dev`
  (`:3000`) and the ADK backend via `uvicorn main:app` (`:8000`, API docs at `/docs`).
  One-time setup: `pnpm install`, then `pnpm install:agent` (`uv sync`), plus
  `gcloud auth application-default login` for Vertex AI. Two env files: root `.env`
  (browser/BFF) and `adk/cofacts_ai/.env` (agent).
- **Prod:** a single **Cloud Run** service with four containers — `ingress` (frontend/BFF),
  `backend` (ADK), `cloudsql-proxy`, and `url-resolver` — defined by `service.template.yaml`
  and deployed by `.github/workflows/deploy.yml`. Containers talk over `localhost`, which is
  also what keeps the unauthenticated `url-resolver` gRPC endpoint off the network.
  `url-resolver`'s headless browser does not run in that container: `BROWSER_BACKEND` is
  pinned to Cloudflare Browser Rendering, which is what lets the sidecar hold 0.5 vCPU /
  512 MiB. It needs the `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` repo secrets.
  The `ingress` image also serves the built Storybook at `/storybook/`.
  It also draws each article's share-preview image at `/article/:id/og.png` (satori +
  resvg-wasm, with Noto Sans TC/SC bundled into the server).
  → decisions: [Cloud Run multi-container deploy](decisions/20260303-cloud-run-multi-container-deploy.md),
  [url-resolver Cloud Run sidecar](decisions/20260828-url-resolver-sidecar-browser-backend.md),
  [Postgres session persistence](decisions/20260506-postgres-session-persistence.md),
  [verifier page pre-fetch](decisions/20260722-url-resolver-verifier-prefetch.md),
  [Storybook in the frontend image](decisions/20261014-serve-storybook-from-frontend-image.md),
  [article og:image in `ingress`](decisions/20261211-article-og-image-in-ingress.md).

## The ADK multi-agent system

The root agent is **`ai_writer`**, the orchestrator that composes fact-check replies. It
invokes sub-agents wrapped as ADK `AgentTool`s (the writer cannot call built-in tools such as
`google_search` / `url_context` alongside function tools in a single agent):

| Agent                                        | Role                                                                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ai_writer`                                  | Orchestrator. Triages, extracts claims, coordinates research + verification, drafts the reply. Runs on **Claude Haiku**; text-only.                                      |
| `ai_investigator`                            | **Discovers** candidate sources via `google_search`.                                                                                                                     |
| `ai_verifier`                                | **Confirms** which source backs which claim, from page text pre-fetched via `url-resolver` plus `url_context`; the only agent that perceives **images / video / audio**. |
| `ai_proofreader_{kmt,dpp,tpp,minor_parties}` | Role-play Taiwan political perspectives to test the reply's neutrality.                                                                                                  |

The `ai_` prefix is only the Python variable name in `adk/cofacts_ai/agent.py`; the ADK runtime
names — the `name=` strings, mirrored in `src/lib/adk.ts` — drop it: `writer`, `investigator`,
`verifier`, `proofreader_*`.

The writer runs on Claude Haiku (`claude-haiku-5-5`) through ADK's `Claude` adapter on Vertex
AI; every other agent runs on Gemini. Agents exchange data through callbacks in
`adk/cofacts_ai/agent.py` (a structured `{content, sources}` JSON contract), and media is
injected as Gemini `FileData` into the verifier by before-model callbacks in
`adk/cofacts_ai/media_filedata.py` and `agent.py`. The same callback chain pre-fetches web pages
for the verifier (`adk/cofacts_ai/resolved_pages.py`) through the internal **url-resolver** gRPC
service (`adk/cofacts_ai/url_resolver/`), so its verdicts rest on page text the system actually
read. The writer never sees media: it forwards the article's `gs://` `attachmentUrl` to the
verifier, and `adk/cofacts_ai/writer_request.py` turns any media part left in its own request
(e.g. a user upload) into a text placeholder, since the Claude adapter cannot carry `FileData`;
it also serializes each tool result whole, since the adapter would otherwise forward only a
result's `content` and drop its `sources` / `cite_as`.
The placeholder keeps an upload's `gs://` URI, which the writer forwards to the verifier like an
`attachmentUrl`. The verifier attaches it only if the URI appears verbatim as the canonical URI
of one of the chat session's own `user-upload-*` artifacts (any version), with that artifact's
stored MIME type: its callback lists artifacts through its callback context, and `AgentTool`
gives the sub-agent ADK's `ForwardingArtifactService`, which answers for the calling writer
session. So a `gs://` string for another session or bucket is never attached (the Vertex AI
service agent can read every bucket in the project), and nothing is passed through session
state. The verifier's instruction forbids describing media that was not actually attached.

Each `AgentTool` call is a **fresh, stateless, single-message session** — a sub-agent sees only
that call's `request` string. So every tool result is stamped with a footnote id (`cite_as`, e.g.
`[^verifier-ygxikp2o]`), and writing that id in a sub-agent's `request` hoists the result's full
text to the top of the request as a block tagged with the same id — both halves in
`adk/cofacts_ai/writer_citations.py`, one in an after-tool callback and one in a before-tool
callback.
→ decisions:
[source-integrity contract](decisions/20260515-agent-source-integrity-contract.md),
[footnote citations for stateless sub-agent calls](decisions/20260722-subagent-context-citations.md),
[verifier page pre-fetch](decisions/20260722-url-resolver-verifier-prefetch.md),
[media injection via callbacks](decisions/20260531-callback-media-injection.md),
[multimodal perception on Vertex AI](decisions/20260606-multimodal-perception-vertex-ai.md),
[writer on Claude Haiku](decisions/20261021-writer-on-claude-haiku.md),
[auth token via ContextVar](decisions/20260603-auth-token-contextvar.md).

## Frontend design system

The UI follows the Penpot file **Cofacts-2026** and the designer's accessibility guide. The
`cofacts-frontend` skill (`.agents/skills/cofacts-frontend/`) holds the working rules: token →
class mapping, Penpot MCP recipes, accessibility, file layout, and the data layer. This section
is only the overview.

- **Tokens:** `design/tokens.json` (exported from Penpot) is the source. `pnpm tokens` generates
  `src/styles/tokens.css` (CSS variables + Tailwind `@theme`), `src/styles/tokens.generated.ts`
  (names for `cn()`'s tailwind-merge). Storybook's Tokens page reads `design/tokens.json` directly.
  CI runs `pnpm tokens:check`. Every color token is a Tailwind color named like the
  Penpot token, so any color utility takes it (`bg-surface-raised`, `text-text-primary`); typography, spacing
  and radius keep their names too (`text-type-body-m`, `p-spacing-16`, `rounded-radius-5`);
  Tailwind's default palette, font sizes, radii and shadows are switched off.
- **Themes:** each semantic token is `light-dark(light, dark)`; `color-scheme` follows
  `prefers-color-scheme` unless `<html data-theme>` forces one. Components never use `dark:`.
- **Global CSS:** `src/styles/global.css` holds only site-wide rules (tokens, body base, the
  focus ring).
- **Components:** `src/components/ui/` holds the Penpot Base components (Button, Badge,
  Toggle, Input, Checkbox, Switch, RadioGroup, Select); icons (`MaterialIcon`, `BrandIcon`,
  `StatusIcon`) are in `src/components/icons/`; shared Cofacts components such as
  `FactCheckReplyTitle` live in `src/components/`. Each has a story with `parameters.penpot`.
- **Data:** the browser never calls rumors-api; route files define server functions, and data
  flows through the TanStack Query cache (see the skill's `references/data-layer.md`).
  `src/routes/(lists)/articles.tsx` is the working example; `src/server/cofacts.server.ts`
  (`cofactsExec`) is server-only and enforced by import protection.
- **URL search params:** list pages keep their filters in the URL. `src/lib/urlSearch.ts` makes the
  router read every query value as text and write lists comma-joined (`replyType=rumor,not-rumor`);
  `src/lib/search-params/` holds one zod schema per page, which never throws on a bad URL. A route
  spreads its page's options (`...articleListSearch`) to get the schema, typed links, and links
  without the page's bad or default values or rumors-site's old params; other params such as
  `utm_source` stay.
  → decision: [List page URL search params](decisions/20261125-list-page-url-search-params.md).
- **UI language:** lingui, with English source text as the message id and gettext catalogs in
  `src/locales/` (en, zh-TW, ja), so rumors-site's translations carry over. The root route reads
  the host (`en.cofacts.tw` → en, `ja.cofacts.tw` → ja, anything else → zh-TW), loads that
  catalog before the first render, and sets `<html lang>`. Components translate with
  `useLingui()` (see the skill's `references/i18n.md`). Why it is built this way:
  [`20261126-lingui-host-locale`](decisions/20261126-lingui-host-locale.md).
- **Site shell:** `__root.tsx` renders the nav (`SiteNav`, and later the footer) around every
  page, and the document scrolls with the nav stuck to the top. A route opts out of the nav or
  footer with `staticData: { hideGlobalNav, hideGlobalFooter }`; `fillViewport` pins it to the
  viewport height (`h-dvh`) so it scrolls inside its own panels. The flags are independent. The
  Cofacts AI layout `_ai` sets `fillViewport` and `hideGlobalFooter`: the chat scrolls inside its
  side panels, so a footer below it could never be reached. `_ai` is pathless so the AI pages
  stay at `/` and `/session/*` for now; Track 5 moves it to `routes/ai/` (`/ai/*`).

Design record: the kb doc
[Phase 3 網站遷移與前端架構](https://github.com/cofacts/kb/blob/main/src/technical-design/cofacts.ai/Phase%203%20網站遷移與前端架構.md).

## Background runs

A turn keeps running after the browser leaves. ADK's `/run_sse` only advances while someone
drains it and cancels the run when its connection closes, so the browser can't be the one
draining. Instead `POST /api/runs/:sessionId/start` makes the BFF (`src/server/runs/`) open
`/run_sse` in a task no browser request owns and append every event to a per-session Redis
Stream. Each open session page keeps one feed, `GET /api/runs/:sessionId/events?since=<event id>`:
ADK's stored events, then the run in progress replayed from Redis, then every run live as it is
written, from this window or any other. Stop is `POST .../cancel`. ADK's server is unchanged; one
plugin (`KeepPartialOnAbortPlugin`) keeps the answer text a stopped run had streamed (not its thoughts). Redis is
required: the rumors-line-bot container on GCE, Redis Cloud on Cloud Run (`REDIS_URL`, read by
the BFF); without it, or while it is down, the chat answers 503.

**Editing a sent message** rewinds the session (ADK's built-in rewind, which appends a marker
event and deletes nothing). The start request carries `rewindTo`, the id of the stored user event.
The BFF stops a run in progress and waits for it to let go of the session (503 `stop_timeout` if
it doesn't; 404 if the event isn't a live user message), copies that event's attachments from
ADK's stored copy, and calls `/run_sse` with `customMetadata.cofacts_rewind_before_invocation_id`.
`RewindOnMessagePlugin` (`adk/cofacts_ai/rewind_plugin.py`) then rewinds and stores the new message
inside that one request. The rewind reverts session state like ADK's default, except the session
`title`, which it keeps. The marker never comes through `/run_sse`: the `started` frame names the
rewound invocation (`rewindBeforeInvocationId`) so every window hides the rewound messages at once
with a stand-in marker, and the run's end catch-up delivers ADK's real one. The browser applies
the same filter as ADK (`src/lib/rewinds.ts`, a port of `_apply_rewinds`) to the history.
**Sending while a run goes**: a text message sent while a run holds the session is queued in a
Redis list (`start` answers `{queued: true, pendingId}`; no 409) and shown below the thinking
indicator as 「等待送出」, with edit and delete (`DELETE .../pending/:pendingId`; 404 once the run
took it in). Every change to the list writes a `pending` snapshot to the session stream, which
feeds pass on as `event: pending`. `PendingMessagesPlugin` (`adk/cofacts_ai/pending_messages_plugin.py`)
takes the queue before the writer's next model call and stores it as a user event of its own
(`customMetadata.cofacts_run_invocation_id` names the run it joined); a run that completes with
messages left hands its lock to a continuation run with them. A message with files is queued too: the BFF saves the files as session artifacts first
(ADK's artifact upload route, which doesn't touch the session) and queues `fileData` references; any
`fileData` the browser sends is checked against ADK's artifact metadata for the user's session.
ADK therefore needs `REDIS_URL` too. → decision:
[pending messages](decisions/20261215-pending-messages.md).

→ decision, with sequence diagrams and the Redis keys:
[background runs on Redis Streams](decisions/20261114-background-runs-redis-streams.md).

## Data & sessions

ADK sessions are persisted with `DatabaseSessionService` — SQLite locally, PostgreSQL via the
Cloud SQL proxy in prod. Production (GCE) uses the `adk` database; every Cloud Run deploy
(dev.cofacts.ai and PR previews) uses `adk_staging` on the same instance, a clone of production:
the `DATABASE_URL` secret those deploys read points at it. Chat artifacts (e.g. the
Google-search suggestion widget, uploaded files) are stored in GCS.
→ decisions: [Postgres session persistence](decisions/20260506-postgres-session-persistence.md),
[writer on Claude Haiku](decisions/20261021-writer-on-claude-haiku.md).

## Observability

Every model turn is traced to **Langfuse**; thumbs-up/down feedback is written back as
Langfuse scores (the secret key stays server-side, proxied through the BFF). Trace-driven
debugging is the team's standard workflow — most decisions here cite the trace that exposed
the problem.

## Invariant

`src/lib/adk.ts` (`AllTools`, the frontend's tool-name → args/response map) must be kept in
**strict sync** with `adk/cofacts_ai/tools.py` and `agent.py`. Changing a tool's shape means
changing both.
