# ASHA Vaani — UI/UX Modernization Plan

Upgrade ASHA Vaani's visual identity, layout framing, and interactive feedback into a modern, welcoming clinical experience that immediately explains what the application is—while keeping 100% of existing voice, clinical extraction, offline sync, and backend logic untouched.

## User Review & Critical Decisions

> [!IMPORTANT]
> All core visual and experiential choices below reflect your confirmed preferences. **No business logic changes**—every API call, voice pipeline, offline outbox flow, clinical rule, and automated test selector (`data-testid`) stays intact. Screen files *are* edited, but only to add presentational markup that reads existing state (phase, `score`, `level`, `visitDay`); the only new state is UI-only (`aboutOpen`), plus the `theme-color` meta value in `App.tsx`.

> [!NOTE]
> **Finale scope (13 Dec 2026).** Built first, for the Round 1 criteria: (1) CBAC risk gauge, (2) live voice waveform, (3) desktop showcase panel. Palette, About drawer, step bars and timeline restyle are follow-ups.

- **Confirmed Aesthetic**: Warm Clinical Trust — Deep Teal primary accents paired with Warm Ivory light surfaces and Deep Slate-Teal dark surfaces for high-contrast daylight and low-light legibility.
- **Confirmed Product Context Placement**: A three-point explanation architecture—a dedicated Desktop Side Panel beside the mobile app on large screens, a concise welcome overview on the Login screen, and a slide-up **About** drawer accessible from the app header on any screen.
- **Confirmed Desktop Framing**: Desktop Showcase layout that pairs the interactive 430px mobile-first app canvas beside a structured product context column on screens `>= 1024px`, collapsing seamlessly to full-bleed mobile below `1024px`.
- **Confirmed Interactive Priorities**: Reactive live voice waveform & tactile mic states, clear multi-step progress indicators for CBAC and Newborn workflows, and a visual CBAC risk gauge alongside clearer newborn danger-sign cards.
- **Recommended Default (Typography & Offline)**: Self-host `Plus Jakarta Sans` (Latin subset, 600/700) and `IBM Plex Mono` (digits) as `woff2` in `apps/web/public/fonts/` so the existing Workbox `globPatterns` precache them and the type is identical offline. **Do not load Google Fonts from the CDN**: Workbox only runtime-caches `/prompts/` audio, so CDN fonts would vanish offline. Keep the system `Noto Sans Devanagari` / `Noto Sans Malayalam` stack for Indic scripts (shipped on Android), avoiding several hundred KB of first-load fonts on 2G. Zero new JS dependencies; JS budget (250 KB gz) unaffected.
- **Palette note**: This reverses the indigo/slate palette from commit `6c4d66a`; `docs/screens/*.png`, pitch-deck screenshots and any demo video must be refreshed after the switch.

---

## 1. Overview & Core Concept

- **What It Does**: ASHA Vaani is a voice-first clinical field assistant built for India's Accredited Social Health Activists (ASHAs). Workers speak naturally in Marathi, Hindi, or Malayalam (including code-mixed speech) to complete **CBAC non-communicable disease screenings** and **Home-Based Newborn Care (HBNC)** visits, with automatic offline encryption, read-back confirmation, and instant ANM danger-sign alerts.
- **Target Audience / Persona**:
  - *Primary Field User*: ASHA health workers conducting door-to-door household screenings on mobile devices in sunlit outdoor and low-connectivity environments.
  - *Evaluators & Clinical Reviewers*: Stakeholders, doctors, and testers opening the app on desktop or mobile who need immediate clarity on what ASHA Vaani is, how the voice workflows operate, and how to test the demo flow.
- **Key Value**: Transforms the current utilitarian prototype into a trustworthy, modern digital health tool where first-time visitors immediately grasp the clinical mission, while field workers get calmer visual hierarchy, clearer live voice feedback, and unambiguous clinical risk cues.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **First Impression & Login**:
   - *Desktop (`>= 1024px`)*: Opens to a balanced two-column showcase. The left panel introduces **ASHA Vaani** ("Voice-first field assistant for ASHA workers"), outlines the two core clinical workflows (CBAC & HBNC), highlights offline AES-GCM storage and multilingual support (`मराठी · हिन्दी · മലയാളം`), includes an interactive expandable walkthrough of the 3-step voice loop, and shows a quiet "Try saying" card with sample phrases for mentors. **No dev OTP (`123456`) on the public site**: production uses Supabase phone OTP, so show login help only as "ask the team for a test number". The right column hosts the live, interactive mobile app canvas.
   - *Mobile (`< 1024px`)*: Opens directly into the full-bleed app with a compact, warm clinical intro block above the language selector explaining what ASHA Vaani does in two clear lines, plus an info icon in the header that opens the **About ASHA Vaani** bottom sheet drawer from any screen.
   - *Login Steps*: Refined language selection tiles with native script prominence, an elevated phone number entry field with `+91` prefix lockup, and a crisp 6-digit OTP input with step indicator dots.
2. **Home Hub**:
   - Clean 3-part header (App Title + Multilingual Gloss, Info/About trigger, Light/Dark theme toggle, and Logout).
   - **Hero Voice Action Card**: Centered focal anchor featuring the tactile Teal microphone button with subtle acoustic ring geometry and clear bilingual prompt (`बोलण्यासाठी दाबा / Tap and speak`).
   - **Workflow Shortcuts**: Side-by-side CBAC Screening and Newborn Visit tiles with subtle clinical iconography, followed by a clean ANM Alerts row.
   - **Due Today List**: Generous touch rows (`>= 60px`) with clean unboxed metadata (`Household · Workflow · Day`) using typographic `·` separators and clear status text paired with subtle semantic indicators (no noisy pill sandwiches).
   - **Voice & Language Controls**: Compact segmented control bars for read-back speed (`Slow / Normal / Fast`) and language switching (`मराठी / हिन्दी / മലയാളം`).
3. **CBAC Voice Screening & Confirmation Flow**:
   - **Step Progress Bar**: Always visible at the top of the flow showing `1. Speak` → `2. Clarify` → `3. Review & Submit`.
   - **Live Voice Capture**: Reactive multi-bar audio waveform around/below the mic driven by the live microphone level, smooth concentric ripples during listening, a calm shimmer/pulse during extraction, and crisp interactive field-capture trackers showing which CBAC fields have been heard in real time.
   - **Clarification & Readback**: Focused single-question prompt cards with tactile tap answers and number pad; on Review, a **Visual CBAC Risk Meter** (segmented scale from `0` to `10+` with the referral threshold marker **after 4 — referral is `total > 4`, i.e. 5+** (`CBAC_REFER_THRESHOLD`, `packages/shared/src/cbac.ts`); the "refer" state comes from `score.refer`, never a hard-coded number; tabular score readout) paired with a clean two-column clinical summary list.
4. **Newborn Visit Note, Danger Check & ANM Alerts**:
   - **Step Progress Bar**: `1. Visit Note` → `2. Danger Check & Save`, shown only on `newbornNote` / `newbornConfirm`. The baby picker (with its **New baby** card) and the **New baby** registration screen (`NewBaby.tsx`: mother's name → date of birth → boy/girl) get their own 3-dot sub-progress instead.
   - **HBNC Day Timeline**: Upgraded 7-day visit strip (`1, 3, 7, 14, 21, 28, 42`) distinguishing **earlier** days (neutral, not "completed"), the highlighted active visit day, and upcoming days. The screen only knows `visitDay` from the DOB, not which visits were done, so it must not imply past visits happened. Showing "completed" needs visit history from the API (out of scope).
   - **15-Second Ring Recorder**: Enhanced circular countdown ring with smooth teal progress stroke, numeric countdown readout, and live acoustic bars.
   - **Danger-Sign Confirmation & Alerts**: High-clarity clinical alert cards with explicit danger labels, verbatim spoken quote block, unmistakable Yes/No confirmation controls for uncertain signs, unchecked-items checklist, and a clean 3-action bottom bar (`Record again`, `Alert ANM`, `Correct`).

### Visual Identity & Theme

- **Aesthetic Direction**: **Warm Clinical Trust** — calm, grounded, tactile public-health design inspired by modern maternal/community care tools. Clean hairline borders, generous whitespace, single-level card elevation, and outdoor daylight contrast (WCAG AA/AAA).
- **Color Palette & Mood** (60-30-10 distribution):
  - *Light Mode (Warm Ivory & Deep Teal)*:
    - Canvas (`--bg`): `#F7F5F0` (Warm Ivory, 60%)
    - Elevated Surface (`--surface`): `#FFFFFF` with subtle hairline `#E5E0D6` (30%)
    - Soft Structural Fill (`--soft`): `#EFECE4`
    - Primary Ink (`--fg`): `#12262A` | Muted Ink (`--muted`): `#55696E`
    - Primary Accent (`--accent` / `--accent-2`): `#0F766E` → `#0D9488` (Deep Clinical Teal, 10%)
    - Accent Soft Tint (`--accent-soft`): `#E6F4F1`
    - Semantic Clinical States (always paired with text/icons, never color alone): Safe `#047857` / `#ECFDF5`, Due/Caution `#B45309` / `#FEF3C7`, Clinical Danger `#B91C1C` / `#FEF2F2`.
  - *Dark Mode (Deep Slate-Teal)*:
    - Canvas (`--bg`): `#091214` | Surface (`--surface`): `#101D20` | Soft (`--soft`): `#182A2F` | Border (`--line`): `#22383E`
    - Primary Ink (`--fg`): `#F1F5F4` | Muted Ink (`--muted`): `#94ABA9`
    - Accent (`--accent` / `--accent-2`): `#14B8A6` → `#2DD4BF` with optical weight compensation.
- **Typography & Hierarchy**:
  - *Display & UI*: `Plus Jakarta Sans` (SemiBold 600 / Bold 700 for titles and CTAs; Regular 400 / Medium 500 for labels) with balanced headline wrapping.
  - *Multilingual Scripts*: `Noto Sans Devanagari` and `Noto Sans Malayalam` bundled in the font stack so Marathi, Hindi, and Malayalam text renders cleanly alongside English glosses.
  - *Clinical Numerals*: `IBM Plex Mono` with `font-variant-numeric: tabular-nums` for CBAC scores, countdown seconds, visit days, phone numbers, and household codes.
- **Component Styling & Layout**:
  - Zero-pill metadata discipline: static statuses, household numbers, and timestamps render as clean inline text with `·` separators rather than floating capsules.
  - Strict mobile thumb ergonomics: all interactive buttons and rows maintain `>= 48px–52px` touch targets, single-level elevation, and `<= 15%` sticky chrome height on mobile.
  - No thick left accent stripes, no decorative pulsing dots on static labels, and no fake telemetry widgets.

### Interactive Feedback & Motion

- **Routine Feedback (`<= 180ms`)**: Subtle scale-down (`0.985`) on tactile button presses, crisp border/tint shifts on hover, and smooth cubic-bezier (`cubic-bezier(0.16, 1, 0.3, 1)`) transitions using compositor-only `transform` and `opacity`.
- **Voice Listening Feedback**: 7-bar reactive acoustic equalizer responding dynamically to the live microphone `level` value, paired with smooth ripple rings on the primary mic button.
- **Drawer & Step Transitions**: Smooth slide-up spring reveal for the **About ASHA Vaani** bottom sheet drawer (with Escape-key and backdrop dismissal) and gentle fade-slide transitions between screening phases.
- **Accessibility**: Full `prefers-reduced-motion` support disabling non-essential animations, clear `focus-visible` outlines in teal, and intact `aria-live` / `role="alert"` clinical announcements.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Presentation-Only Styling Layer (Zero Logic Touch)**
  - *Chosen Approach*: Keep all existing state management, hooks, API clients, IndexedDB outbox encryption, voice adapters, shared clinical algorithms, and `data-testid` attributes untouched; apply upgrades strictly through CSS design tokens, layout wrappers, and presentational sub-components.
  - *Why*: Directly honors the constraint not to alter functionality while keeping regression risk low across unit and end-to-end flows. Screen files still receive presentational markup (gauge, waveform, progress), so run `pnpm e2e` (10 flows + screenshots) after every visual change.
  - *Alternatives Considered*: Introducing a new component library or refactoring screen state into a router—rejected to avoid changing working behavior and to stay well inside the 250 KB JS bundle limit.

- **Decision 2: Responsive Showcase Shell vs. Expanding Mobile Screens to Full Desktop Width**
  - *Chosen Approach*: On desktop (`>= 1024px`), display an editorial product context panel on the left and the authentic 430px mobile app viewport on the right; on mobile/tablet (`< 1024px`), render only the full-bleed mobile app with the slide-up About drawer.
  - *Why*: Eliminates the "lonely narrow strip in an empty desktop void" issue while preserving the genuine mobile-first ergonomics designed for field ASHA workers—and gives desktop visitors immediate clarity on what ASHA Vaani is.
  - *Alternatives Considered*: Stretching single-column clinical forms across 1440px—rejected because long horizontal form lines hurt scannability and diverge from the real mobile field experience.

- **Decision 3: Zero Extra Runtime Packages (Pure CSS + Inline SVG)**
  - *Chosen Approach*: Build the live voice waveform, CBAC risk gauge, step progress bars, clinical icons, and About drawer with semantic CSS and crisp inline SVGs.
  - *Why*: Preserves offline PWA speed on low-end 2 GB Android devices and keeps the production bundle comfortably below the enforced 250 KB gzipped budget.
  - *Alternatives Considered*: Installing Tailwind CSS or an animation/icon library—rejected to preserve existing stylesheets without bloating the bundle or risking visual churn.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Layout

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│                        Viewport Shell (Responsive)                          │
│                                                                             │
│  Desktop (>= 1024px): Two-Column Showcase      Mobile (< 1024px): Full-Bleed│
│  ┌──────────────────────────┐  ┌─────────────────────────────────────────┐  │
│  │  Product Context Panel   │  │       Interactive Mobile App Canvas     │  │
│  │  • What ASHA Vaani Is    │  │  ┌───────────────────────────────────┐  │  │
│  │  • CBAC & HBNC Overview  │  │  │ Header: Title · About(?) · Theme  │  │  │
│  │  • Interactive 3-Step    │  │  └─────────────────┬─────────────────┘  │  │
│  │    Voice Flow Guide      │  │                    ▼                    │  │
│  │  • Offline & Languages   │  │  ┌───────────────────────────────────┐  │  │
│  │  • Demo Test Reference   │  │  │ Active Screen (Unchanged Logic)   │  │  │
│  │    (Read-Only Info)      │  │  │  • Login (+ Intro Card)           │  │  │
│  │                          │  │  │  • Home (Hero Mic · Due List)     │  │  │
│  │                          │  │  │  • CBAC Speak / Confirm (+ Gauge) │  │  │
│  │                          │  │  │  • Newborn Note / Confirm         │  │  │
│  │                          │  │  │  • ANM Alerts                     │  │  │
│  └──────────────────────────┘  │  └───────────────────────────────────┘  │  │
│                                │  ┌───────────────────────────────────┐  │  │
│                                │  │ Slide-Up About Drawer (Modal)     │  │  │
│                                │  └───────────────────────────────────┘  │  │
│                                └─────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
                                        │
                 (All existing hooks, API, Voice, Outbox, Shared
                  Clinical Rules & Backend remain 100% unchanged)
```

### Data Model & State

- **Unchanged Core Application State**: All existing state (active screen, selected language, speech rate, light/dark theme, user profile, online connectivity, known beneficiaries, speech transcripts, CBAC drafts, newborn extraction results, and encrypted outbox sync) remains completely untouched.
- **New UI-Only Local State**:
  - `aboutOpen` (boolean in the top-level shell/context): Controls the slide-up **About ASHA Vaani** drawer from the header info button on any screen.
  - `activeGuideStep` (interactive step index inside the Desktop Context Panel & About Drawer): Allows visitors to click through the 3 stages of how ASHA Vaani works (`1. Speak Naturally` → `2. Smart Clinical Extraction` → `3. Confirm & Sync Offline`) with clear visual illustrations.

### Interactive Component & State Mapping

- **Header Info Trigger → About Drawer**: Clicking the `?` / Info button in the top bar sets `aboutOpen = true`, revealing a slide-up sheet with drag handle, multilingual overview, workflow summary, and demo access reference; clicking the backdrop, close button, or pressing `Escape` dismisses it without interrupting underlying screen state.
- **Live Voice Level → Reactive Waveform**: Existing `level` (`0.0–1.0`) and `listening` props passed to the mic components drive 7 CSS-scaled acoustic bars and ring halo intensity in real time, gracefully collapsing to a subtle resting state when idle or when `prefers-reduced-motion` is active.
- **Existing Screen Phase → Step Progress Bar**: Maps existing CBAC screen/phase states (`cbacSpeak` → Step 1, `pickName`/`newSex`/`ask`/`symptoms` → Step 2, `readback`/`correcting`/`submitting` → Step 3) and Newborn states (`newbornNote` → Step 1, `newbornConfirm` → Step 2; baby picker and `NewBaby` steps `mother`/`dob`/`sex` → separate sub-progress) into a read-only visual progress indicator—requiring zero changes to state transitions.
- **Existing `score.total` & `score.refer` → Visual CBAC Risk Gauge**: Renders the existing computed CBAC score onto a segmented visual risk bar (`0–4 No referral`, `5+ Refer for NCD Screening`, i.e. `total > CBAC_REFER_THRESHOLD`) with tabular numeric readout and explicit text status. The existing `data-testid="score"` keeps the bare number (e2e asserts its exact text).
- **Existing `VISIT_DAYS` & `visitDay` → HBNC Timeline Strip**: Shows earlier days (neutral), the active today milestone, and upcoming visit days along a connected horizontal track using the existing `visitDay` value. No "completed" state without visit history.
