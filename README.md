# ASHA Vaani

A voice-first field assistant for ASHA workers. She speaks, and the app fills the form.
It covers two flows: CBAC (NCD risk) screening and home-based newborn visits. Supported languages are Marathi, Hindi and Malayalam, including code-mixed speech.

```
packages/shared   Zod schemas + types, CBAC scoring, range checks, contradiction rules,
                  danger-phrase lists, rule extractor, prompts (mr/hi/ml + English gloss),
                  name matching. Used by both web and api. 100 % unit-test coverage.
apps/api          Fastify + Zod + pino. Supabase JWT auth (JWKS), idempotent POSTs,
                  LLM / STT / TTS / SMS adapters, Supabase Postgres + Storage.
apps/web          React + Vite PWA (Workbox). Web Speech STT behind an adapter,
                  encrypted IndexedDB outbox, background sync.
docs/screens      Screenshots taken by the e2e suite (390 px, Android Chrome UA).
```

## Run it locally

Needs Node 22 and pnpm 10.

```bash
pnpm install
```

```bash
# API with in-memory demo data, dev login (any +91 number, OTP 123456), rule-based extractor
AUTH_MODE=dev REPO=memory PORT=8080 pnpm dev:api
```

```bash
VITE_API_URL=http://localhost:8080 pnpm dev:web
```

Open http://localhost:5173 on a phone or in Chrome's device mode. Log in as `9800000001` with OTP `123456`. That number is the seeded ASHA, and her due list includes Ramesh Patil and a day-3 newborn.

## Tests

```bash
pnpm test         # shared (unit, 100 % coverage enforced) + api (integration)
```

```bash
pnpm typecheck
```

```bash
pnpm build        # includes the 250 KB gzipped JS budget check for the web app
```

```bash
pnpm e2e          # Playwright: starts the API and a production web build, drives both flows
```

The e2e suite replaces the microphone with a scripted recogniser (`?fake=1` exposes `window.__ashaTest.say(text)`). Everything else is real: the production PWA build, the API, idempotency and IndexedDB encryption.

### "Done when" checklist

| Requirement | Where it is verified |
|---|---|
| CBAC flow end-to-end with the example sentence | e2e `CBAC by voice…`: chips tick live, 3 name matches by sound, alcohol and exercise asked aloud one at a time and answered "नाही", score 7 with the red referral card, read-back, "waist is 94" changes only waist (edit recorded), "बरोबर" submits, Home shows Submitted |
| Newborn flow end-to-end with the example sentence | e2e `newborn visit…`: day 3 highlighted, red cards quoting "बाळाचे पाय थंड लागतात" / "नीट दूध ओढत नाही", Breathing and Cord listed as not checked, Alert ANM sends an SMS with initials and a 30-day audio link, बरोबर saves the visit |
| Offline CBAC saves and syncs without duplication | e2e `offline CBAC…`: "Saved on phone", the record is encrypted at rest, and the first sync's response is deliberately dropped after the server saved it. The retry reuses the Idempotency-Key, so the server ends with exactly one form |
| Scoring, range and danger-list tests | `packages/shared/test/*` (112 tests, 100 % statements, branches, functions and lines) |
| Auth rejection and idempotent retry | `apps/api/test/api.test.ts` (30 tests): missing, malformed, foreign-key, expired and wrong-issuer tokens. Replay, mismatch, in-flight, stale-takeover and 5xx-release cases |

Other "when things go wrong" cases are covered by e2e: noise (low confidence → repeat → tap choices after 2 failures), out-of-range age re-asked with the heard value, Hindi speech with a Marathi setting ("Switch to Hindi?", then recognition restarts in Hindi), and an API slower than 8 s (Retry and typing fallback).

## How the pieces fit

- **Same rules on phone and server.** `assembleCbacExtraction` and `assembleNewbornExtraction` in `packages/shared` handle correction merging, sex prefill, contradictions, range checks, scoring, danger-phrase merging and language resolution. The API runs them after the LLM. The phone runs them after the offline rule extractor. The server re-scores on `POST /cbac`, and its score is the one that counts.
- **Danger signs are never dropped.** The reviewed phrase list runs on every transcript, whatever the LLM says. LLM-only and fuzzy matches are shown as red cards marked "needs confirmation", and the visit cannot be saved until she answers them.
- **LLM calls.** Temperature 0, JSON schema from `zod-to-json-schema`, a 6 s budget and one retry on schema failure. If the LLM times out or keeps failing, the API falls back to the shared rule extractor (logged as `llm_fallback_rules`) so she always gets a form.
- **Idempotency.** Every POST needs an `Idempotency-Key` (UUID). Keys are reserved with a unique constraint, the response is stored and replayed, and a different body with the same key returns 409. A reservation with no response after 60 s can be taken over, so a container that dies mid-request cannot block an offline form forever.
- **Offline.** Every submit goes through an AES-GCM-encrypted IndexedDB outbox, even when online. The key is a non-extractable WebCrypto key. Sync runs on `online`, on Background Sync wake-ups, when the app becomes visible, and every 30 s. For forms captured offline, extraction re-runs on sync but only fills fields she left empty. Offline Alert ANM opens an `sms:` link with the same text.
- **Auth.** Supabase JWTs are verified against JWKS (cached by `jose`) on every route. It runs in an `onRequest` hook rather than `preHandler`, so an unauthenticated request is rejected before its body is parsed or validated. ASHAs only reach their own beneficiaries (others return 404) and their own audio paths.
- **Logs.** pino logs the route pattern, status and timing. Bodies, query strings (names are searched by `q=`) and tokens are never logged.

## Deploying

- **Database:** apply `apps/api/supabase/migrations/0001_init.sql` to a Supabase project in ap-south-1 (Mumbai). It creates the tables, RLS on every table, pg_trgm + fuzzystrmatch, `match_beneficiaries()`, the sign-up trigger and the private `audio` bucket. Enable asymmetric JWT signing keys (JWKS) and phone auth.
- **API:** `apps/api/Dockerfile` builds a stateless container for Cloud Run asia-south1 or ECS/App Runner ap-south-1. Configuration is in `apps/api/.env.example`. The config refuses dev auth or the memory repo when `NODE_ENV=production`.
- **Nightly audio purge:** run `node dist/purgeAudio.js` daily, for example from Cloud Scheduler with a Cloud Run job.
- **OpenAPI:** served at `GET /openapi.json`. `pnpm --filter @asha/api openapi` writes it to a file.
- **Web:** `pnpm --filter @asha/web build` and serve `dist/` as static files. Set `VITE_API_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

## Not yet verified, and needed before field use

- **Real devices.** Web Speech (mr-IN / hi-IN / ml-IN), the parallel MediaRecorder, silence and SNR detection, and on-device voices have not been tested on a 2 GB Android phone. The e2e tests use a scripted recogniser. The record-first / `/stt` fallback switches on automatically after an `audio-capture` error, but has also only been exercised in code, not on a device.
- **Live services.** The Supabase repo and SQL, the OpenAI-compatible LLM adapter, MSG91 and Sarvam STT/TTS are written against their public APIs but have not been run against live accounts. Integration tests use the in-memory repo and fake adapters. Choose an LLM endpoint that processes data in India.
- **Clinical and language review.** The danger-phrase lists (`packages/shared/src/danger.ts`, version `2026-11-28.draft`) and every prompt translation are drafts. They need a clinician and native speakers of Vidarbha/Marathwada Marathi, Bhojpuri-influenced Hindi and Malabar Malayalam to review them.
- **The offline rule extractor is deliberately simple.** It does not understand Hindi or Marathi number words ("अठ्ठेचाळीस"); the server LLM does. Offline, she confirms or taps those fields.
- **SMS.** The DLT template text must match `ALERT_SMS_TEMPLATE` exactly, and the audio link's domain must be whitelisted with DLT. SMS retries run in-process with backoff; for a stateless container, move them to a durable queue (e.g. Cloud Tasks). Delivery reports arrive at `POST /webhooks/sms-dlr?token=…`, in a generic shape that needs mapping to the provider's format.
- **Pre-recorded prompts.** `public/prompts/manifest.json` is empty, so the app falls back to an on-device voice, then `/tts`, then text only. Recording the fixed prompts is still to do.
