# YearTrace API contract

Base: `/api` (Vite dev proxy -> http://localhost:3001). JSON unless noted. Types: `recap/server/src/types.ts` (copy the TS interfaces into the client; do not import zod in the client).

Headers on every call after session creation: `x-session-id: <uuid>`. If `/api/config` says `authRequired: true`, also send `Authorization: Bearer <Firebase ID token>`.
Errors: non-2xx with `{ "error": string }`.

| Method + path | Body | Response |
|---|---|---|
| GET `/config` | | `{ authRequired: boolean, geminiConfigured: boolean, firebase: object \| null }` (`firebase` = web config for `initializeApp`, null when auth is off) |
| POST `/session` | | `{ sessionId }` |
| GET `/connections` | | `Connection[]` (always 3 entries: github, jira, calendar) |
| POST `/connect/github` | `{ profile?: string, token?: string }` (at least one; `profile` = profile URL or username, public activity only; `token` = read-only PAT for private repos) | `Connection` |
| POST `/connect/jira` | `{ siteUrl, email, apiToken }` | `Connection` |
| POST `/connect/calendar` | `{ accessToken }` (Google OAuth access token, scope `calendar.readonly`, obtained client-side) | `Connection` |
| POST `/connect/sample` | | `Connection[]` (connects all 3 sample sources) |
| DELETE `/connect/:source` | | `Connection[]` |
| POST `/sync` | `{ from: "YYYY-MM-DD", to: "YYYY-MM-DD" }` | `{ activities: number, links: number, initiatives: number, warnings: string[] }` |
| GET `/activities?source=&q=&kind=` | | `Activity[]` sorted by ts asc |
| PATCH `/activities/:id` | `{ private: boolean }` | `Activity` |
| POST `/privacy/bulk` | `{ field: "repo"\|"source", value, private }` | `{ updated: number }` |
| GET `/links` | | `Link[]` (includes rejected) |
| PATCH `/links/:id` | `{ status: "confirmed"\|"rejected"\|"auto" }` | `{ links: Link[], initiatives: Initiative[] }` (initiatives are regrouped) |
| POST `/links` | `{ from, to }` | `{ links: Link[], initiatives: Initiative[] }` |
| GET `/initiatives` | | `Initiative[]` |
| GET `/metrics` | | `Metrics` |
| POST `/insights` | | `{ dimensions: { key, findings: Finding[], insufficientEvidence: string[] }[], droppedFindings: number }` (slow, 10-40s; saved; `?refresh=1` writes a new one) |
| POST `/report` | | `{ summary, sections: { key, items: Finding[] }[], insufficientEvidence: string[], droppedItems: number }` (slow) |
| POST `/plan` | | `{ headline, yearSummary, timeline, workDone, strengthsObserved, mistakes, quarterlyRoadmap, insufficientEvidence, droppedItems }` (slow). `timeline` counts are measured in code; the rest is AI text checked against the cited activities |
| POST `/import` | `{ name, text, date }` | `Connection & { range, warnings }`. Adds notes (`.txt`, `.md` or pasted text), tables (`.csv`, `.tsv`) or calendar exports (`.ics`). `date` (YYYY-MM-DD) is used for text without its own date. At most 300,000 characters per file |
| GET `/corrections` | | `Correction[]` = `{ id, claim, note, evidenceIds }[]`, what the user said about AI claims |
| POST `/corrections` | `{ claim, note, evidenceIds }` | `Correction[]`. Used by every later AI answer, and marks saved results as stale |
| DELETE `/corrections/:id` | | `Correction[]` |
| GET `/insights`, `/report`, `/plan` | | `{ data, stale }`: the saved result (`data` is null if there is none). `stale` is true when the synced data has changed since. Never calls the AI |
| GET `/chat` | | `ChatTurn[]`, the saved conversation, oldest first |
| POST `/chat` | `{ question: string }` | `ChatTurn` = `{ question, answer: { answer, evidenceIds: string[], confidence, thinEvidence: boolean }, askedAt }`. The server adds earlier turns as context |
| DELETE `/chat` | | `[]` |
| POST `/share` | | `{ markdown: string, excludedCount: number }` (report as shareable markdown, private data removed) |

Finding = `{ title, text, evidenceIds: string[], confidence: "high"|"medium"|"thin", caveat: string }`.
Evidence IDs look like `GH-PR-acme/api#123`, `JIRA-PAY-42`, `CAL-<eventId>`. Resolve them via `GET /activities` (cache the list) to render chips, tooltips and source links (`Activity.url`).
The `/connect/*` requests except `sample` also accept `from` and `to`, and their `Connection` has `warnings: string[]`. When another source is already loaded, its period is used instead, so that all data covers the same dates.
If a source fails during `/sync`, its earlier activities stay and `Connection.error` says why. If every source fails, the period doesn't change either.
A private source or repository (`/privacy/bulk`) also applies to its items that are loaded later. Making activities private deletes the AI results and the chat answers that cite them.
Limits: 120 requests a minute per user, and 20 for the POST routes that can call the AI (`/insights`, `/report`, `/plan`, `/chat`, `/share`). `/share` answers 409 if private text is found in the copy.
Private activities are still returned by `/activities` (with `private: true`) so the user can toggle them back.
