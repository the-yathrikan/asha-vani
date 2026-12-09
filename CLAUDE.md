# ASHA Vaani — Claude Code Guide

Voice-first, offline-capable PWA for India's ASHA community health workers (`mr`, `hi`, `ml` + code-mixed English). Built for the **Scaler × Wispr Flow** Grand Finale (13 Dec 2026).

## Monorepo Layout

- `packages/shared` (`@asha/shared`) — Zod schemas, CBAC scoring (`cbacScore`), HBNC visit-day math (`visitDueToday`, `dayOfLife`), danger-sign phrase matching (`danger.ts`), rule extractors (`ruleExtractCbac`, `ruleExtractNewborn`), phonetic name matching (`Double Metaphone` + transliteration), and multilingual prompts (`mr`, `hi`, `ml`, `en` gloss). **Must keep 100% Vitest coverage.**
- `apps/api` (`@asha/api`) — Fastify 5 + Zod + pino HTTP API.
  - `src/app.ts` — CORS (supports `https://*.vercel.app` wildcards), Swagger `/openapi.json`, Bearer JWT `onRequest` hook, `Idempotency-Key` UUID `preHandler`/`onSend` hooks, unified `{ code, message, field? }` error handler.
  - `src/routes/forms.ts` — `/extract/cbac`, `/extract/newborn`, `POST /cbac`, `POST /visits`, `GET /alerts`, `POST /alerts`.
  - `src/routes/misc.ts` — `/health`, `/healthz`, `/me`, `/beneficiaries/match`, `/beneficiaries/newborns`, `/due-today`, `/audio/upload-url`, `/stt`, `/tts`, `/webhooks/sms-dlr`.
  - `src/adapters/` — Swappable `SttAdapter`/`TtsAdapter` (`SarvamStt`/`SarvamTts`), `LlmAdapter` (`RulesLlm`/`OpenAiCompatibleLlm`), `SmsAdapter` (`ConsoleSms`/`Msg91Sms`), `StorageAdapter` (`MemoryStorage`/`SupabaseStorage`).
  - `supabase/migrations/` — `0001_init.sql`, `0002_production_hardening.sql`, and `seed.sql` (date-relative).
- `apps/web` (`@asha/web`) — React 19 + Vite 6 + Workbox PWA.
  - Encrypted IndexedDB outbox (`asha-vaani` DB, AES-GCM non-extractable WebCrypto key) in `src/lib/store/`.
  - Screens: `Login`, `Home`, `CbacSpeak`, `CbacConfirm`, `NewbornNote`, `NewbornConfirm`, `AlertsView`.
  - Bundle budget enforced by `scripts/check-bundle.mjs` (**250 KB gz** max JS).

## Commands (Windows PowerShell)

Use `;` (not `&&`) in PowerShell, and ensure `pnpm` (`%APPDATA%\npm`) is on `PATH`:

```powershell
pnpm typecheck                  # Typecheck all 3 packages
pnpm test                       # 112 shared tests (100% cov) + 30 API tests
pnpm build                      # Build shared, api (dist/server.js), and web (bundle check)
pnpm e2e                        # Playwright mobile e2e tests
docker compose up --build       # Local stack: web :5173, api :8080 (AUTH_MODE=dev, REPO=memory)
```

## Production Deployment

- **Frontend:** Vercel (`vercel.json`) → `https://asha-vani.vercel.app`
- **Backend:** Render (`render.yaml`) → `https://asha-vani.onrender.com` (`/health`)
  - Uses `AUTH_MODE=supabase`, `REPO=supabase`, `STT_PROVIDER=sarvam`, `TTS_PROVIDER=sarvam`, `LLM_PROVIDER=rules`, `SMS_PROVIDER=console`.
- **Database/Auth/Storage:** Supabase (Mumbai).

## Guardrails

- **Never commit real secrets or `.env` files** (`.env.example` templates only).
- **Preserve `docker compose up`** working out of the box with zero required env vars (`AUTH_MODE=dev`, `REPO=memory`, `DEV_SEED=true`).
- **Keep `@asha/shared` at 100% test coverage** and **`@asha/web` total JS under 250 KB gz**.
- **Do not replace the Fastify backend** with serverless functions or add unnecessary microservices.
