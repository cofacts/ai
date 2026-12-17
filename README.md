# Cofacts.ai

This is the web application for [Cofacts.ai](https://cofacts.ai), a chat-based AI assistant for collaborative fact-checking. It provides a modern TanStack Start application with an integrated multi-agent system powered by Google's [ADK](https://google.github.io/adk-docs/) that can research claims, verify sources, and help compose fact-check replies.

## Prerequisites

- Node.js 22.19+ (lingui needs it; `pnpm tokens` runs a `.ts` script with Node's built-in type
  stripping)
- Python 3.12+
- Google Cloud CLI (`gcloud`) with application default credentials
- pnpm

> **Note:** This repository includes a pnpm-lock.yaml file. Please ensure you have pnpm installed.

## Getting Started

1. Install Node.js dependencies:

```bash
pnpm install
```

> **Note:** This will _not_ install Python dependencies. You must run the next step manually.

2. Install Python dependencies for the ADK agent:

```bash
pnpm install:agent
```

> **Note:** This will automatically setup a `.venv` (virtual environment) inside the `adk` directory.
>
> To activate the virtual environment manually, you can run:
>
> ```bash
> source adk/.venv/bin/activate
> ```

3. Authenticate with Google Cloud for Vertex AI:

```bash
gcloud auth application-default login
```

4. Set up environment variables:

For the ADK backend agent:

```bash
cp adk/cofacts_ai/.env.example adk/cofacts_ai/.env
```

Edit `adk/cofacts_ai/.env` and fill in the required values.

For the frontend UI (Vite / TanStack Start):

```bash
cp .env.example .env
```

Edit `.env` to configure your browser-safe variables (e.g. Langfuse keys).

The chat needs Redis (`REDIS_URL`, `redis://localhost:6379` in `.env.example`): a turn keeps
going after the browser tab closes, and every open window shows every run live. `pnpm dev`
starts it for you with `docker compose up -d redis` (published on `127.0.0.1:6379`), so Docker
must be running. Without Redis, the chat answers 503.

5. Start the development server:

```bash
pnpm dev
```

This starts Redis (`docker compose up -d redis`), then the UI and agent servers concurrently:

- http://localhost:3000 for UI
- http://localhost:8000 for ADK web
- http://localhost:8000/docs for ADK API docs

## Agent evaluation

The Verifier/Writer evaluation suite is self-contained in `adk/`; no
`cofacts-ai-eval` checkout is required after importing cases. Historical
conversation fixtures remain local pending publication authorization.

```bash
cd adk
uv sync --group dev
uv run pytest -q
uv run python -m cofacts_eval import --raw-dir /path/to/langfuse/raw --output evals/cases.jsonl
uv run python -m cofacts_eval inspect --target writer
```

See [the evaluation guide](docs/evaluation.md) for generating candidate outputs,
grading with the Codex CLI, source-capture limitations and human review. Model
runs send selected case contents to the relevant model service; unit tests do not.

## Deployment

This project uses GitHub Actions for automated deployments to Google Cloud Run.

### Vertex AI IAM requirements

The agent talks to Gemini through Vertex AI and feeds it Cofacts media as
`gs://` URIs, which involves two separate identities and two separate
permissions. Both must be granted on the project set via `GC_PROJECT_ID`.
The writer agent runs on **Claude Haiku 5.5** (`claude-haiku-5-5`) through the
same Vertex AI project and `GOOGLE_CLOUD_LOCATION`, so that model must also be
enabled for the project in Vertex AI Model Garden (Anthropic's terms are
accepted once per project); `roles/aiplatform.user` below covers calling it.

1. **Calling the model** — the Cloud Run runtime service account
   (`SERVICE_ACCOUNT_EMAIL`) needs **Vertex AI User** (`roles/aiplatform.user`,
   which includes `aiplatform.endpoints.predict`):

   ```bash
   gcloud projects add-iam-policy-binding "$GC_PROJECT_ID" \
     --member="serviceAccount:<SERVICE_ACCOUNT_EMAIL>" \
     --role="roles/aiplatform.user"
   ```

   Missing this surfaces as `403 PERMISSION_DENIED` on
   `aiplatform.endpoints.predict` for the model resource.

2. **Reading the media** — when Gemini fetches a media object from GCS,
   it uses the Vertex AI service agent
   (`service-<PROJECT_NUMBER>@gcp-sa-aiplatform.iam.gserviceaccount.com`), **not**
   the runtime service account. That agent needs read access to the media bucket:

   ```bash
   gcloud storage buckets add-iam-policy-binding gs://<MEDIA_BUCKET> \
     --member="serviceAccount:service-<PROJECT_NUMBER>@gcp-sa-aiplatform.iam.gserviceaccount.com" \
     --role="roles/storage.objectViewer"
   ```

   Missing this surfaces as a `storage.objects.get` denial on the bucket object
   (note: it's a cross-project grant if the bucket lives in another project).

### Local Docker Testing

To build and test both Docker images locally (mirroring what the CI pipeline does):

1. Make sure `adk/cofacts_ai/.env` exists and is filled in (see [Getting Started](#getting-started) step 3).

2. Build and start the containers:

```bash
docker compose up --build
```

This will:

- Build the **frontend** image from the root `Dockerfile`
- Build the **backend** image from `adk/Dockerfile`
- Start both containers, with the frontend waiting for the backend to be healthy

3. Open http://localhost:3000 to test the application.

To stop:

```bash
docker compose down
```

### Staging Environment

- **Trigger**: Every push or merge to the `master` branch.
- **URL**: cofacts-ai-236494820908.asia-east1.run.app .
- **Traffic**: The `master` version always receives 100% of the traffic.

### PR Previews

- **Trigger**: Every Pull Request (opened or updated).
- **Behavior**: A dedicated revision is created for each PR with a unique tag.
- **URL**: You can find the preview URL in the GitHub PR comments or the "Deployments" section of the PR sidebar.
- **Isolation**: Each PR has its own isolated preview environment, and deployments to `master` will not interrupt existing PR previews.

## Available Scripts

The following scripts can also be run using pnpm:

- `dev` - Starts both UI and agent servers in development mode
- `dev:ui` - Starts only the UI server (Vite)
- `dev:agent` - Starts only the ADK agent server
- `build` - Builds the application for production
- `preview` - Previews the production build
- `test` - Runs the Vitest unit tests, and renders every Storybook story (running its `play` function) in headless Chromium. Run `pnpm exec playwright install chromium` once before the first run.
- `lint` - Runs ESLint for code linting
- `format` - Formats code using Prettier
- `check` - Runs both Prettier and ESLint (format and lint)
- `install:agent` - Installs Python dependencies for the agent using `uv`
- `storybook` - Starts Storybook (component catalog) on port 6006
- `build-storybook` - Builds static Storybook; deployed images serve it at `/storybook/`
- `i18n:extract` - Adds new UI strings to the catalogs in `src/locales/`; fill in the zh-TW translations after running it
- `i18n:validate` - Fails if the catalogs miss a string in the code or zh-TW or ja lacks a translation; CI runs it
- `codegen` - Regenerates `src/server/gql/` from the rumors-api GraphQL schema. Run after editing any `graphql(\`...\`)` document so the generated types stay in sync.

### GraphQL Codegen

Server-side GraphQL queries are typed via [`@graphql-codegen/client-preset`](https://the-guild.dev/graphql/codegen/docs/guides/react-vue#client-preset). Define queries inline with the `graphql` tag from `@/server/gql` and dispatch them through `cofactsExec` (see `src/server/cofacts.server.ts`). Both are server-only: use them inside a `createServerFn` handler.

```ts
import { graphql } from '@/server/gql'
import { cofactsExec } from '@/server/cofacts.server'

const GetSomethingDocument = graphql(`
  query GetSomething { ... }
`)

const data = await cofactsExec(GetSomethingDocument)
```

The schema source is `https://api.cofacts.tw/graphql` (see `codegen.ts`). The generated `src/server/gql/` directory is committed.

## 📚 Documentation

- [ADK Documentation](https://google.github.io/adk-docs/) - Learn more about the ADK and its features
- [TanStack Start Documentation](https://tanstack.com/start/latest) - Learn about TanStack Start features and API
- [TanStack Query Documentation](https://tanstack.com/query/latest) - Learn about TanStack Query for data fetching

## Contributing

Feel free to submit issues and enhancement requests!

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Troubleshooting

### Agent Connection Issues

If you see "I'm having trouble connecting to my tools", make sure:

1. The ADK agent is running on port 8000
2. You have run `gcloud auth application-default login`
3. Both servers started successfully

### Python Dependencies

If you encounter Python import errors:

```bash
cd adk
uv sync
```
