# YearTrace API contract

Base: `/api` (Vite dev proxy -> http://localhost:3001). JSON unless noted. Types: `recap/server/src/types.ts` (copy the TS interfaces into the client; do not import zod in the client).

Headers on every call after session creation: `x-session-id: <uuid>`. If `/api/config` says `authRequired: true`, also send `Authorization: Bearer <Firebase ID token>`.
Errors: non-2xx with `{ "error": string }`.

| Method + path | Body | Response |
|---|---|---|
| GET `/config` | | `{ authRequired: boolean, geminiConfigured: boolean, firebase: object \| null }` (`firebase` = web config for `initializeApp`, null when auth is off) |
| POST `/session` | | `{ sessionId }` |
| GET `/connections` | | `Connection[]` (always 3 entries: github, jira, slack) |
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
| GET `/insights`, `/report`, `/plan` | | `{ data, stale }`: the saved result (`data` is null if there is none). `stale` is true when the synced data has changed since. Never calls the AI |
| GET `/chat` | | `ChatTurn[]`, the saved conversation, oldest first |
| POST `/chat` | `{ question: string }` | `ChatTurn` = `{ question, answer: { answer, evidenceIds: string[], confidence, thinEvidence: boolean }, askedAt }`. The server adds earlier turns as context |
| DELETE `/chat` | | `[]` |
| POST `/share` | | `{ markdown: string, excludedCount: number }` (report as shareable markdown, private data removed) |

Finding = `{ title, text, evidenceIds: string[], confidence: "high"|"medium"|"thin", caveat: string }`.
Evidence IDs look like `GH-PR-acme/api#123`, `JIRA-PAY-42`, `CAL-<eventId>`. Resolve them via `GET /activities` (cache the list) to render chips, tooltips and source links (`Activity.url`).
Private activities are still returned by `/activities` (with `private: true`) so the user can toggle them back.
