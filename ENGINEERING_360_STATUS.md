# YearTrace: status and file map

What is built and where it lives. For the purpose, the design of the AI checks and setup, see [README.md](README.md). For endpoints see [API.md](API.md), for hosting see [DEPLOY.md](DEPLOY.md).

## Stack

- **Client:** React 19, TypeScript, Vite 8, plain CSS with a light theme. The development server passes `/api` to port 3001.
- **Server:** Node 24, Express 5, TypeScript run with `tsx`, Zod 4, helmet, cors, express-rate-limit.
- **Database:** MongoDB through Mongoose, optional. `users` holds accounts, `sessions` one workspace per user, `connections` one document per source. Workspace data and tokens are encrypted with a key derived from `AUTH_SECRET`, so that value must not change.
- **AI:** Google Gemini through `@google/genai`, default model `gemini-3.5-flash-lite`, set with `GEMINI_MODEL` and `GEMINI_REPORT_MODEL`.
- **Sign-in:** email and password, or the demo account. Firebase (Google sign-in, password reset, one-click Calendar) is optional.

## File map

```text
server/src/
  index.ts, app.ts, config.ts     start, middleware, settings
  routes/, errorHandler.ts        /api endpoints by area, error answers
  workspace.ts                    applies synced data, privacy and links to a workspace
  share.ts                        shareable Markdown with leak check
  auth.ts, rateLimits.ts          login, tokens, workspace ownership, limits
  session.ts, sessionStore.ts     workspaces in memory and in MongoDB
  db.ts, models/, vault.ts        connection, schemas, encryption
  http.ts, logger.ts              outgoing requests, log with secrets removed
  types.ts                        domain types, AI schemas, request schemas
  connectors/                     github, jira, calendar, imported notes and files, sample data
  correlate/                      links between activities, initiatives
  analysis/                       metrics, quarter counts, rule-based signals
  ai/                             prompt context, Gemini call, generators, answer cleanup
  evidence.ts, privacy.ts         citation checks, private items and leak check
client/src/
  App.tsx, screens.ts             sign-in gate, layout, navigation
  api.ts, auth.ts, types.ts       server calls, login, shared types
  context/, hooks/                loaded workspace, actions, sync, generation
  screens/                        sign-in and the six screens
  components/                     shared parts, and one folder per area
  styles/                         one file per area, tokens.css holds all design values
```

## Behaviour worth knowing

- GitHub works with a public username alone. A read-only token adds private repositories.
- Privacy choices are saved with the workspace and survive syncs, period changes and reconnecting. If a source fails to sync, its earlier data stays and the error is shown on its card.
- AI results and the conversation are saved. Results are marked out of date when data changes, and deleted when an item they may use becomes private or a source is disconnected.
- Sample data never replaces real connections.
- Locally, requests and upstream calls are logged to `server/server.log` and `GET /api/logs`. In production logs go to stdout only, and that endpoint is off.

## Checks

```powershell
cd server; npm run typecheck; npm test
cd ../client; npm run build
```

Database tests run only with `TEST_MONGODB_URI`, in a temporary database. Live Jira, Google Calendar and Firebase sign-in are not covered by automated tests.
