# YearTrace

**Live app: [year-end-client.vercel.app](https://year-end-client.vercel.app)** (API: [year-end-review.onrender.com](https://year-end-review.onrender.com/health)). The free server sleeps when idle, so the first visit can take about a minute.

**YearTrace turns a person's year into an honest review and a realistic plan, with evidence for every claim.**

A year of work is spread over pull requests, tickets and meetings. When a review or a planning talk comes up, engineers rely on memory, forget early work, and can't easily show how a ticket became a fix. A general AI chatbot writes a nice summary, but it can invent things.

YearTrace connects GitHub, Jira Cloud and Google Calendar, takes in your own notes and files, links related work, counts what can be counted in code, and lets AI interpret the rest only where it can cite real activity. It is for your own reflection, not for ranking people.

## What it does

| Need | Feature |
|---|---|
| "What did I actually do?" | **Dashboard** and **Activity Explorer**: totals counted by code, a monthly chart and a searchable timeline |
| "Use what I have" | **Notes and files**: journal notes, retrospectives, project logs, expense or activity tables and calendar exports (`.txt`, `.md`, `.csv`, `.tsv`, `.ics`, or pasted text). Each dated entry becomes evidence the AI can cite. `#private` keeps an entry out |
| "Which months drained me most?" | Monthly meeting hours and weekend work, counted by code, next to what your own notes say. Without notes the app says that feelings aren't recorded |
| "How does it fit together?" | **Initiatives**: a ticket, its meetings and its pull requests grouped by ticket keys, PR links, or similar wording within 10 days. You can confirm, reject or add links |
| "Answer my question" | **AI Analyst**: answers in plain words with clickable evidence, and can be challenged. The conversation is saved |
| "What do the patterns say?" | **Insights**: contribution, execution, collaboration, quality and growth, plus what the data can't show |
| "What should I improve?" | **Year analysis and plan**: each quarter, turning points, what was done, possible blind spots, what went wrong, and one goal for each of Q1 to Q4 |
| "That's not right" | **Corrections**: say what is wrong with an AI claim. Later results use your account, and say so if the evidence contradicts it |
| "I need something to share" | **Review and share**: a Markdown review without private items |

No accounts to connect? Choose **Continue as Demo Engineer**, then **Integrations > Load sample workspace**.

## How it works

```text
Tools, notes, files ─────> connectors ──> activities ──> links ──> initiatives
                                              │ (private items removed)
                                              ├──> metrics, counted by code ──> Dashboard
                                              └──> prompt ──> Gemini ──> checks ──> AI screens
```

- `client/`: React 19, TypeScript, Vite, plain CSS
- `server/`: Node 24, Express 5, TypeScript, Zod, Mongoose
  - `connectors/` load and normalize activity, `correlate/` links it, `analysis/` counts it
  - `routes/` holds the endpoints by area, `workspace.ts` applies changes to a workspace
  - `ai/` builds the prompt, calls Gemini and cleans answers, `evidence.ts` checks citations, `privacy.ts` guards private items
- MongoDB is optional. Without it everything stays in memory.

The API is described in [API.md](API.md), deployment in [DEPLOY.md](DEPLOY.md).

## How made-up claims are limited

1. Totals are computed in code and handed to the model. The app labels them *Measured* and AI text *AI interpretation*.
2. The model must answer in a fixed JSON schema, which the server validates.
3. The server removes citations that don't match an activity the model was shown. Insights, review items and plan items with no valid citation are dropped. "What you did" items must cite their own source, and a quarter summary must cite work from that quarter.
4. Items whose title or text contains a number above 10 that is not in the data are dropped. For plan goals, the reason is checked.
5. Confidence is capped by the amount of evidence: one activity is always "thin", and "high" needs at least three.
6. A chat answer without valid evidence, or with an unknown number, is still shown but marked as weakly supported.

These checks prove that the evidence exists, not that the interpretation is right. That is why the evidence is linked next to each claim.

## Security and privacy

- Private items are left out of links, metrics and prompts. Calendar events marked private in Google start private. Privacy choices are remembered when you change the period or reconnect, and a private repository stays private for new items.
- Making an item private deletes saved AI results and the saved answers that cite or quote it.
- The shareable review is blocked if it contains the ID, title or a 20-character fragment of a private item.
- Access tokens, activities, conversations and AI results are stored with AES-256-GCM, bound to their owner. The demo account is never saved.
- Passwords use salted scrypt. Logins are signed tokens that expire after 8 hours. Every workspace request checks the owner.
- Jira addresses must be `https` Atlassian hosts, and redirects are refused, so the server can't be pointed at other systems.
- Text from other people (ticket titles, invitations) is passed to the model as untrusted data and can't close the data block.
- Input is validated with Zod, requests are rate limited, and tokens are removed from logs.

## Run it locally

Needs Node 24.

```bash
cd server
npm ci
cp .env.example .env      # add GEMINI_API_KEY for the AI screens, the rest is optional
npm run dev               # http://localhost:3001

cd ../client              # in a second terminal
npm ci
npm run dev               # http://localhost:5173
```

## Tests

```bash
cd server && npm run typecheck && npm test
cd client && npm run build
```

The server tests use a stubbed model and stubbed GitHub and Jira, so they need no keys. They cover linking, metrics, citation and number checks, the year plan, private items, sessions, rate limits and production settings. Tests that need a database are skipped unless `TEST_MONGODB_URI` is set. The client has no automated tests.

## Honest limits

- A sync loads at most 400 pull requests, 200 reviews, 200 issues and 400 searched commits, 500 tickets and 1000 calendar events. The app warns when a limit is reached.
- Reviews are dated by when the pull request was opened, because GitHub search does not return the review date.
- Calendar access needs a Google token, which lasts about an hour. After that, connect again to sync. One-click Google sign-in needs Firebase settings.
- Repeating events in a calendar export are counted once, and event times are read as written, without time zones.
- Linking by wording can be wrong, which is why links can be corrected.
- The share check finds copied text, not a reworded private fact.
- Login tokens can't be revoked before they expire.
