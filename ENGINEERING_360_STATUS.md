# Engineering 360 — Implementation Summary & Reference Guide

## 1. Product Overview
**Engineering 360** is an AI-powered personal Engineering Year-in-Review and Growth Planning application for individual software engineers. It ingests engineering activity from **GitHub**, **Jira Cloud**, and **Google Calendar / Google Meet** (plus a cross-linked **Sample Workspace**), links related work across platforms into end-to-end **Initiatives**, separates code-computed **Measured Facts** from **AI Interpretations**, verifies every AI citation against real activity IDs, and generates a **Q1–Q4 Year-End Growth Plan**, **5-Dimensional Insights**, **AI Analyst Q&A**, and a **Privacy-Filtered Shareable Year-in-Review**.

---

## 2. Tech Stack & Runtime URLs
- **Frontend (`recap/client`):** React 19 + TypeScript + Vite 8 + accessible custom dark-mode CSS (`http://localhost:5173`, proxies `/api` → `http://localhost:3001`)
- **Backend (`recap/server`):** Node.js 24 + Express 5 + TypeScript (`tsx watch`) + `zod` v4 + `helmet` + `cors` + `express-rate-limit` (`http://localhost:3001`)
- **Database:** MongoDB Atlas through Mongoose (`MONGODB_URI`, database `engineering360`). Without it the server runs in memory only.
  - `users`: accounts, unique email, salted scrypt password hash
  - `sessions`: one workspace per user (`userId` → `users`)
  - `connections`: one per source per session (`userId` → `users`, `sessionId` → `sessions`)
  - Access tokens, activities and AI results are encrypted with AES-256-GCM, using a key derived from `AUTH_SECRET`
- **AI Engine:** Google Gemini API (`@google/genai`, default `gemini-3.5-flash-lite`) using JSON-Schema structured outputs (`z.toJSONSchema`)
- **Authentication:**
  - **Built-in Local Auth (active out-of-the-box):** `crypto.scryptSync` salted password hashing + `timingSafeEqual` + HMAC-SHA256 signed bearer tokens (`e360.<payload>.<sig>`), plus 1-click Demo Engineer login
  - **Firebase Auth (optional upgrade):** Google OAuth popup + Email/Password verified server-side via `firebase-admin` when `FIREBASE_PROJECT_ID` and `FIREBASE_WEB_CONFIG` are set
- **Testing:** Vitest + Supertest (17 tests; the 2 database tests in `test/persistence.test.ts` run only when `TEST_MONGODB_URI` is set, and use a temporary database)
- **Live Diagnostics & Logs:**
  - Disk log file: `recap/server/server.log` (all tokens/keys auto-redacted)
  - In-browser live console: **Live Logs / Hide Logs** toggle button in the top-right header bar (`GET /api/logs`)

---

## 3. Directory & File Map

```text
recap/
├── API.md                                  # REST API contract between client and server
├── ENGINEERING_360_STATUS.md               # This architecture & progress reference
├── server/
│   ├── .env.example                        # Environment template (PORT, GEMINI_API_KEY, AUTH_MODE, FIREBASE_*)
│   ├── .env                                # Local runtime secrets (untracked)
│   ├── server.log                          # Live redacted HTTP & upstream API log file
│   ├── package.json                        # Scripts: dev, start, typecheck, test
│   ├── src/
│   │   ├── index.ts                        # Server bootstrap & port listener
│   │   ├── app.ts                          # Express middleware (helmet, cors, rate-limit, request logger)
│   │   ├── config.ts                       # Env configuration & runtime Gemini key setter
│   │   ├── logger.ts                       # Ring-buffer + server.log logger with secret redaction
│   │   ├── http.ts                         # Timeout-safe fetch wrapper with upstream error extraction & logging
│   │   ├── types.ts                        # Domain types & Zod schemas (Activity, Link, Initiative, Metrics, AI schemas)
│   │   ├── auth.ts                         # scrypt local signup/login/demo + Firebase ID token auth + session ownership guard
│   │   ├── session.ts                      # Workspace lifecycle: active sessions in memory, restored from MongoDB per user
│   │   ├── sessionStore.ts                 # Maps a session to the sessions and connections collections
│   │   ├── db.ts                           # MongoDB connection and index setup
│   │   ├── vault.ts                        # AES-256-GCM encryption for saved tokens and work data
│   │   ├── models/                         # Mongoose schemas: user, session, connection
│   │   ├── evidence.ts                     # Drops hallucinated IDs & caps confidence (high >=3, medium >=2, else thin)
│   │   ├── privacy.ts                      # Excludes private items pre-prompt & deterministic post-generation leak check
│   │   ├── routes.ts                       # All /api/* endpoints
│   │   ├── connectors/
│   │   │   ├── common.ts                   # Date range check, Jira key & PR URL regex extraction
│   │   │   ├── github.ts                   # Public username/URL or PAT -> PRs, reviews, issues, commits, repo languages
│   │   │   ├── jira.ts                     # HTTPS Atlassian SSRF guard + Basic API token -> tickets, changelog, reopen count
│   │   │   ├── calendar.ts                 # Google Calendar v3 (calendar.readonly) -> Meet/multi-attendee meeting metadata
│   │   │   └── sample.ts                   # Cross-linked sample dataset (GitHub + Jira + Google Meet + private 1:1s)
│   │   ├── correlate/
│   │   │   ├── links.ts                    # Deterministic (jira_key, pr_url) + 10-day cross-source keyword linker + manual overrides
│   │   │   └── initiatives.ts              # Connected-component grouping into cross-platform engineering initiatives
│   │   ├── analysis/
│   │   │   └── metrics.ts                  # Deterministic code-computed counts, monthly series & per-project totals
│   │   └── ai/
│   │       ├── gemini.ts                   # @google/genai structured JSON wrapper with timeout, retry & prompt-injection guard
│   │       └── prompts.ts                  # Year-End Plan (Q1-Q4), 5-D Insights, Year-in-Review, Analyst Chat & Share Markdown
│   └── test/
│       ├── domain.test.ts                  # Unit tests: SSRF guard, reopens, linker, initiatives, evidence verifier, leak guard, metrics
│       └── api.test.ts                     # HTTP tests: auth, session hijack prevention, sample sync, link confirm, bulk privacy, share
└── client/
    ├── vite.config.ts                      # Proxies /api -> http://localhost:3001
    └── src/
        ├── App.tsx                         # Auth gate, top header (Live Logs + Log out), Gemini key banner & screen router
        ├── api.ts                          # Typed fetch client attaching Bearer token + x-session-id
        ├── auth.ts                         # Local token auth + Firebase Email/Password/Google OAuth + Calendar OAuth scope helper
        ├── types.ts                        # Client TypeScript interfaces
        ├── format.ts                       # Date, month, number & markdown download formatters
        ├── index.css / components.css / screens.css
        ├── hooks/                          # useBootstrap, useSync, useGenerated, useAction
        ├── context/                        # WorkspaceProvider (range, connections, activities, links, initiatives, metrics)
        ├── components/
        │   ├── LogsDrawer.tsx              # Live server & upstream API log console in the UI
        │   ├── Sidebar.tsx                 # 6-screen navigation + user avatar & sign out
        │   ├── DateRangePicker.tsx         # Year & custom date range selector
        │   ├── MonthlyChart.tsx            # Accessible SVG/bar monthly activity chart per source
        │   ├── EvidenceChips.tsx           # Clickable source-colored activity citation chips
        │   ├── FindingCard.tsx             # AI finding card with confidence badge, evidence chips & caveat
        │   ├── explorer/                   # ActivityTimeline, ActivityRow, InitiativesView, LinkInspector
        │   ├── integrations/               # GithubCard, JiraCard, CalendarCard, ConnectionCard
        │   └── review/                     # SharePanel (copy & download leak-checked Markdown)
        └── screens/
            ├── SignInScreen.tsx            # Sign in / Create account / Google OAuth / 1-click Demo Engineer
            ├── DashboardScreen.tsx         # Measured totals, monthly chart, top initiatives & project breakdown
            ├── IntegrationsScreen.tsx      # Date range + GitHub + Jira + Google Calendar + Sample Workspace
            ├── ExplorerScreen.tsx          # Unified timeline, private toggles, bulk repo/source exclusion & Link Inspector
            ├── InsightsScreen.tsx          # 5-Dimensional Engineering Analysis (Contribution, Execution, Collaboration, Quality, Growth)
            ├── AnalystScreen.tsx           # Conversational Q&A over engineering history with evidence chips & challenge support
            └── ReviewScreen.tsx            # Tab 1: Year-End Growth Plan (Q1-Q4) | Tab 2: Annual Year-in-Review & Share
```

---

## 4. What Is Completed and Verified
1. **Authentication & Session Isolation**
   - Email/Password Sign-Up, Sign-In, Show/Hide Password, Quick Demo Sign-In, top-right **Log out** button, and strict per-user session ownership (`x-session-id` bound to authenticated `uid`).
2. **GitHub Connector + Auto-Sync + Token Diagnostics**
   - Works with **public username/profile URL alone** (no token) or with a **Fine-Grained / Classic PAT** for private repos.
   - Sanitizes pasted tokens (strips quotes, whitespace, or accidental `Bearer ` prefix), detects wrong key types (e.g. `AIza...` Gemini keys), and logs exact upstream `api.github.com` status and error messages.
   - Pulls authored PRs, reviewed PRs, issues, commit search, and direct-to-branch commits across recently pushed repos (with primary repo language).
3. **Jira Cloud & Google Calendar / Meet Connectors + Sample Workspace**
   - **Jira:** HTTPS `*.atlassian.net` / `*.jira.com` SSRF allowlist, assigned tickets via JQL, changelog reopen counter.
   - **Google Calendar / Meet:** `calendar.readonly` OAuth popup (when Firebase configured) or pasted OAuth access token; filters out solo focus blocks and declined invites; uses metadata only; auto-marks private events.
   - **Sample Workspace:** 1-click realistic dataset linking Jira tickets, Google Meet sessions, and GitHub PRs.
4. **Cross-Platform Correlation & Privacy Guarantees**
   - Deterministic `jira_key` and `pr_url` links + 10-day cross-source vocabulary links, grouped into `Initiatives` with user Confirm / Reject / Manual Link overrides.
   - Private items are stripped **before** building links, metrics, or Gemini prompts, and `findLeaks()` scans shareable Markdown **after** generation.
5. **Gemini AI Features (with Code-Enforced Evidence Verification)**
   - **Year analysis and plan (`POST /api/plan`):** Quarter-by-quarter review, work done per source (Jira, GitHub, meetings), mistakes with improvements, and a Q1–Q4 plan for next year. The server removes claims with unknown evidence or invented numbers.
   - **5-Dimensional Insights (`POST /api/insights`):** Contribution, Execution, Collaboration, Quality & Ownership, Technical Growth + explicit `insufficientEvidence`.
   - **AI Analyst Chat (`POST /api/chat`):** Multi-turn Q&A with clickable citation chips, `thinEvidence` flag, and ability to challenge conclusions.
   - **Annual Year-in-Review & Share (`POST /api/report`, `POST /api/share`):** 8-section annual review + leak-checked shareable Markdown.
6. **Live Observability (`LogsDrawer` + `server.log`)**
   - Every HTTP request, upstream GitHub/Jira/Google call, and Gemini invocation is logged with latency and upstream messages (secrets automatically redacted) to stdout, `recap/server/server.log`, and the in-browser **Live Logs** panel.

---

## 5. Quick Run & Test Commands

```powershell
# Terminal 1 — Backend API (http://localhost:3001)
cd recap\server
npm run dev

# Terminal 2 — Frontend UI (http://localhost:5173)
cd recap\client
npm run dev

# Run Typechecks & Automated Tests
cd recap\server
npm run typecheck
npm test
```

---

## 6. Remaining / Optional Next Steps
- **Live Test Checkpoints:** Verify your live GitHub sync with the new **Live Logs** drawer open, then click **Generate Year-End Plan** to inspect the Gemini Q1–Q4 output.
- **Optional Connector Tests:** Test live Jira Cloud credentials or a Google Calendar `calendar.readonly` OAuth token if desired (or use Sample Workspace alongside live GitHub).
- **Optional Firebase OAuth Config:** Add `FIREBASE_PROJECT_ID` and `FIREBASE_WEB_CONFIG` in `recap/server/.env` if you want live Google Sign-In popup + 1-click Google Calendar OAuth popup.
- **Final Hackathon Polish:** Add root `recap/README.md` with judge setup & 2-minute demo script once you're happy with all live flows.
