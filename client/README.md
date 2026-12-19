# YearTrace – client

React + TypeScript + Vite frontend (plain CSS, no UI library).

```bash
npm install
npm run dev     # http://localhost:5173, proxies /api to http://localhost:3001
npm run build   # type-check and production build
npm run lint
```

The backend contract is in the [API contract](https://github.com/AdnanCodes786/year-end-review/blob/main/API.md). When the server reports `authRequired`, the app shows the sign-in screen (email and password, the demo account, and Google if Firebase is configured) and sends the token as a Bearer token.

Styles live in `src/styles`, one file per area. `tokens.css` holds every colour, type and spacing value and explains the rules of the visual system. The Archivo typeface is self-hosted under the SIL Open Font License.
