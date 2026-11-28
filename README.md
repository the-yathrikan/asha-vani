# ASHA Vaani

A voice-first field assistant for ASHA workers. She speaks, and the app fills the form.
It covers two clinical workflows: **CBAC** (non-communicable disease risk screening) and **Home-Based Newborn Care (HBNC)** visits. Supported languages are Marathi (`mr`), Hindi (`hi`), and Malayalam (`ml`), including code-mixed speech.

## 1. Project Overview

ASHA Vaani reduces manual form entry for community health workers in low-connectivity environments:

- **Voice-first capture with live feedback:** Speech is extracted into structured fields with live status chips, phonetic name matching across Devanagari/Malayalam/Latin scripts, missing-field voice re-asking, read-back confirmation, and spoken corrections.
- **Offline-first PWA:** Every submission is written to an AES-GCM encrypted IndexedDB outbox (using a non-extractable WebCrypto key) and synced via `Idempotency-Key` retries, Background Sync, visibility events, and periodic polling.
- **Clinical safety:** Danger-sign phrase matching (`packages/shared/src/danger.ts`) runs on every newborn transcript regardless of LLM output, and CBAC scores are recomputed authoritatively on the server.

## 2. Architecture Overview

```text
packages/shared   Zod schemas + types, CBAC scoring, range checks, contradiction rules,
                  danger-phrase lists, rule extractor, prompts (mr/hi/ml + English gloss),
                  name matching. Used by both web and api.
apps/api          Fastify + Zod + pino HTTP API. Supabase JWKS JWT auth, idempotent POSTs,
                  LLM / STT / TTS / SMS adapters, Supabase Postgres + Storage, and
                  nightly audio purge job (dist/purgeAudio.js).
apps/web          React + Vite PWA (Workbox). Web Speech STT with MediaRecorder fallback,
                  encrypted IndexedDB outbox, background sync, Nginx container for Docker.
docs/screens      Mobile screenshots captured by the Playwright e2e suite (390px viewport).
```

### How the Pieces Fit

- **Shared domain rules (`packages/shared`):** `assembleCbacExtraction` and `assembleNewbornExtraction` handle correction merging, sex prefill, contradictions, range checks, scoring, danger-phrase merging, and language detection on both client and server.
- **Idempotency (`apps/api`):** Every `POST` request requires an `Idempotency-Key` UUID header. Reservations are stored in `idempotency_keys` (or memory in dev mode) so offline retries replay cleanly without duplicating forms.
- **Auth & isolation:** Every protected route verifies the Bearer JWT in an `onRequest` hook before parsing the body. ASHAs can only access their own beneficiaries and audio paths.
- **Logging:** `pino` logs route pattern, status code, and timing only; request bodies, query strings, and auth tokens are never logged.

## 3. Technology Stack

- **Monorepo:** `pnpm` workspaces (`pnpm@10.28.0`), Node.js `>=22`, TypeScript `~5.9`
- **Shared package (`@asha/shared`):** Zod, `double-metaphone`, Vitest (100% coverage)
- **Backend (`@asha/api`):** Fastify 5, `fastify-type-provider-zod`, `@fastify/cors`, `@fastify/rate-limit`, `@fastify/swagger`, `jose` (JWKS), `@supabase/supabase-js`, `esbuild`
- **Frontend (`@asha/web`):** React 19, Vite 6, `vite-plugin-pwa` (Workbox), `@supabase/auth-js`, Web Crypto API + IndexedDB, Playwright
- **Database & Storage:** Supabase (PostgreSQL with `pg_trgm` & `fuzzystrmatch`, Row Level Security, Phone OTP Auth, private `audio` Storage bucket)
- **Optional External Adapters:** OpenAI-compatible India-region LLM, Sarvam AI (STT/TTS), MSG91 (DLT SMS)

## 4. Local Setup Instructions (Without Docker)

Prerequisites: **Node.js 22+** and **pnpm 10+**.

```bash
pnpm install
```

Start the API (in-memory demo data, dev OTP `123456`, rule-based extractor):

```bash
# Linux/macOS
AUTH_MODE=dev REPO=memory PORT=8080 pnpm dev:api
```

```powershell
# PowerShell
$env:AUTH_MODE="dev"; $env:REPO="memory"; $env:PORT="8080"; pnpm dev:api
```

In a second terminal, start the frontend:

```bash
# Linux/macOS
VITE_API_URL=http://localhost:8080 pnpm dev:web
```

```powershell
# PowerShell
$env:VITE_API_URL="http://localhost:8080"; pnpm dev:web
```

Open `http://localhost:5173` on a mobile device or Chrome DevTools device mode. Sign in with `9800000001` and OTP `123456` to see the seeded ASHA due list (including Ramesh Patil and a day-3 newborn visit).

### Tests, Typecheck, Build & E2E

```bash
pnpm test         # packages/shared (100% coverage enforced) + apps/api integration tests
pnpm typecheck    # TypeScript check across all workspace packages
pnpm build        # builds api + web (including 250 KB gzipped JS budget check)
pnpm e2e          # Playwright mobile e2e against built PWA + API (?fake=1 speech)
```

## 5. Docker Compose Instructions

The project runs locally in containers with zero cloud credentials required (defaults to `AUTH_MODE=dev`, `REPO=memory`, `DEV_SEED=true`, `LLM_PROVIDER=rules`):

```bash
docker compose up --build
```

- **Frontend (Nginx + built PWA):** `http://localhost:5173`
- **Backend API:** `http://localhost:8080`
- **Health check:** `http://localhost:8080/health` (also `/healthz`)

The `web` service waits until `api` passes its `/health` check. To stop and remove containers:

```bash
docker compose down
```

To run Docker Compose against a live Supabase project instead of in-memory demo data, export the Supabase variables (or place them in a root `.env` file, which is git-ignored) and override `AUTH_MODE=supabase`, `REPO=supabase`, `NODE_ENV=production`, and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` before running `docker compose up --build`.

## 6. Supabase Setup Instructions

1. Create a Supabase project in the **Mumbai (`ap-south-1`)** region.
2. In **Authentication -> Providers -> Phone**, enable Phone OTP authentication (configure your SMS provider).
3. In **Authentication -> Signing Keys (JWT)**, enable **asymmetric JWT signing keys (JWKS)** (e.g. ECC P-256) so the API can verify tokens via `/auth/v1/.well-known/jwks.json`.
4. Open the **SQL Editor** and run the migrations in order:
   1. `apps/api/supabase/migrations/0001_init.sql` (creates `pg_trgm` + `fuzzystrmatch`, tables, `match_beneficiaries()`, `handle_new_user()` trigger, RLS policies on all 7 tables, and the private `audio` bucket with `audio_read_own` storage policy)
   2. `apps/api/supabase/migrations/0002_production_hardening.sql` (pins `search_path = public, extensions` on `match_beneficiaries` and enforces 5 MB / audio MIME limits on the `audio` bucket)
5. *(Optional for testing)* Sign in once with test ASHA/ANM phone numbers and adapt `apps/api/supabase/seed.sql` to populate sample beneficiaries.
6. Copy your **Project URL** and **Anon/Publishable Key** to the frontend (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`), and keep your **Service Role Key** strictly on the backend (`SUPABASE_SERVICE_ROLE_KEY`). Never expose `SUPABASE_SERVICE_ROLE_KEY` in `apps/web` or `VITE_*` variables.

## 7. Vercel Deployment Instructions (Frontend)

1. Import this repository into Vercel.
2. Leave the **Root Directory** as the repository root (`.`) so `vercel.json` is picked up automatically (this ensures workspace package `@asha/shared` is available during build):
   - **Install Command:** `pnpm install --frozen-lockfile`
   - **Build Command:** `pnpm --filter @asha/web build`
   - **Output Directory:** `apps/web/dist`
3. Add Environment Variables in Vercel Project Settings:
   - `VITE_API_URL`: Your deployed Render API URL (e.g. `https://asha-vaani-api.onrender.com`, no trailing slash)
   - `VITE_SUPABASE_URL`: Your Supabase project URL
   - `VITE_SUPABASE_ANON_KEY`: Your Supabase anon/publishable key
4. Deploy. Vercel serves the app over HTTPS with SPA fallback rewrites (`vercel.json`), `no-cache` headers on `sw.js` / `sw-sync.js`, and `manifest.webmanifest` headers for mobile PWA installability.
5. After deploying, copy your Vercel production URL (e.g. `https://asha-vaani.vercel.app`) into the Render backend's `CORS_ORIGINS` variable.

## 8. Render Deployment Instructions (Backend)

A `render.yaml` Blueprint is included at the repository root, or you can create a **Web Service** manually in Render:

1. Connect the repository and select **Node** runtime (or Docker using `apps/api/Dockerfile`).
2. For native Node runtime from repository root:
   - **Build Command:** `pnpm install --frozen-lockfile && pnpm --filter @asha/api build`
   - **Start Command:** `pnpm --filter @asha/api start`
   - **Health Check Path:** `/health`
3. Set the required environment variables in Render (`NODE_ENV=production`, `HOST=0.0.0.0`, `AUTH_MODE=supabase`, `REPO=supabase`, `CORS_ORIGINS=https://your-vercel-domain.vercel.app`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, plus optional LLM/SMS/Sarvam keys). Render injects `PORT` automatically.
4. *(Optional)* Schedule a daily Render Cron Job running `pnpm --filter @asha/api job:purge-audio` (or `node apps/api/dist/purgeAudio.js`) to purge audio recordings older than `AUDIO_RETENTION_DAYS` (default `30`).

## 9. Required Environment Variables

See `apps/web/.env.example` and `apps/api/.env.example` for full templates.

### Frontend (`apps/web/.env.example`)

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Yes | Base URL of the backend API (default `http://localhost:8080`). |
| `VITE_SUPABASE_URL` | Prod | Supabase project URL. Leave empty locally to use `/dev/login`. |
| `VITE_SUPABASE_ANON_KEY` | Prod | Supabase anon/publishable key. Never put the service-role key here. |

### Backend (`apps/api/.env.example`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | `development`, `test`, or `production`. Production rejects `AUTH_MODE=dev` and `REPO=memory`. |
| `PORT` | Yes | `8080` | Port the Fastify server listens on (`process.env.PORT`). |
| `HOST` | Yes | `0.0.0.0` | Network interface to bind. |
| `CORS_ORIGINS` | Yes | `http://localhost:5173,http://localhost:4173` | Comma-separated allowed frontend origins (supports `*` wildcards such as `https://*.vercel.app`). |
| `AUTH_MODE` | Yes | `supabase` | `supabase` (JWKS verification) or `dev` (local ES256 keys + `/dev/login`). |
| `REPO` | Yes | `supabase` | `supabase` (PostgreSQL) or `memory` (in-memory demo store). |
| `SUPABASE_URL` | When `supabase` | — | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | When `REPO=supabase` | — | Server-only Supabase service-role key. |
| `SUPABASE_AUDIO_BUCKET` | No | `audio` | Private Supabase Storage bucket name for recordings. |
| `LLM_PROVIDER` | No | `rules` | `rules` (deterministic extractor) or `openai-compatible`. |
| `LLM_BASE_URL` | When `openai-compatible` | — | India-region OpenAI-compatible endpoint URL. |
| `LLM_API_KEY` | When `openai-compatible` | — | API key for the LLM endpoint. |
| `LLM_MODEL` | When `openai-compatible` | — | Model identifier. |
| `LLM_AUTH_HEADER` | No | `authorization` | Header name used for LLM authentication. |
| `LLM_TIMEOUT_MS` | No | `6000` | LLM request timeout before falling back to rules. |
| `SMS_PROVIDER` | No | `console` | `console` (in-memory/dev) or `msg91`. |
| `MSG91_AUTH_KEY` | When `msg91` | — | MSG91 Flow API auth key. |
| `MSG91_TEMPLATE_ID` | When `msg91` | — | DLT-approved MSG91 template ID. |
| `MSG91_SENDER_ID` | No | — | Optional sender ID. |
| `SMS_DLR_TOKEN` | When using DLR | — | Shared secret for `/webhooks/sms-dlr?token=...`. |
| `STT_PROVIDER` | No | `none` | `none` or `sarvam` (fallback for `/stt`). |
| `TTS_PROVIDER` | No | `none` | `none` or `sarvam` (fallback for `/tts`). |
| `SARVAM_API_KEY` | When `sarvam` | — | Sarvam AI API subscription key. |
| `RATE_LIMIT_PER_MIN` | No | `120` | Requests per minute per authenticated user / IP. |
| `AUDIO_RETENTION_DAYS` | No | `30` | Days before `purgeAudio` deletes stored recordings. |
| `DEV_SEED` | No | `true` | Seeds demo ASHA/ANM/beneficiaries when `REPO=memory`. |
| `LOG_LEVEL` | No | `info` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`). |
| `APP_VERSION` | No | `0.1.0` | Version returned by `/health` and `/healthz`. |

## 10. API Endpoints and Health-Check Information

- **Health checks (public, no auth):**
  - `GET /health` -> `200 { "ok": true, "version": "0.1.0" }`
  - `GET /healthz` -> `200 { "ok": true, "version": "0.1.0" }`
- **OpenAPI spec (public):** `GET /openapi.json` (or generate locally with `pnpm --filter @asha/api openapi`)
- **Authenticated ASHA endpoints (Bearer JWT required; `POST` requires `Idempotency-Key` UUID):**
  - `GET /me` — Current user profile, language, linked ANM phone
  - `GET /due-today` — Today's newborn and CBAC due list
  - `GET /beneficiaries/match?q=...` — Top 3 phonetic/trigram beneficiary matches
  - `POST /extract/cbac` — Transcript extraction + CBAC scoring + missing/conflict checks
  - `POST /extract/newborn` — Newborn danger-sign + check extraction
  - `POST /cbac` — Submit CBAC screening (server recomputes authoritative score)
  - `POST /visits` — Submit home-based newborn visit
  - `POST /alerts` — Send ANM SMS alert with signed 30-day audio link
  - `POST /audio/upload-url` — Issue signed Storage upload URL
  - `POST /stt?lang=...` — Server speech-to-text fallback (raw `audio/*` body)
  - `POST /tts` — Server text-to-speech fallback
- **Webhooks:** `POST /webhooks/sms-dlr?token=...` — SMS delivery status callback
- **Dev-only routes (`AUTH_MODE=dev` only, disabled in production):** `POST /dev/login`, `PUT/GET /dev/storage/*`, `GET /dev/state`

## Not Yet Verified for Field Use

- **Real Android devices:** Web Speech (`mr-IN`, `hi-IN`, `ml-IN`), parallel `MediaRecorder`, SNR estimation, and on-device TTS voices need physical testing on target 2 GB Android devices.
- **Live external services:** Supabase live auth/storage, India-region OpenAI-compatible LLM, MSG91 DLT SMS, and Sarvam STT/TTS have been verified against mocks/in-memory adapters in automated tests and require live credential verification after cloud provisioning.
- **Clinical & language review:** `packages/shared/src/danger.ts` and prompt translations are drafts awaiting clinician and native-speaker review.
- **Pre-recorded prompts:** `apps/web/public/prompts/manifest.json` is empty (`{}`); the app currently falls back to on-device voices, `/tts`, or text-only display.
