# Deploying YearTrace

The browser talks only to Vercel. Vercel serves the React app and passes every `/api/...` request to the Express server on Render, which uses MongoDB Atlas and Gemini.

Do the steps in order. Never paste a secret into a file that goes to GitHub, a chat or a screenshot.

## 1. Change the database password

The current password was shared in a chat, so treat it as public.

1. Atlas > **Database Access** > your user > **Edit** > **Edit Password** > generate a new one (letters and digits only avoids escaping problems) > **Update User**.
2. Put the new password into `MONGODB_URI` in `recap/server/.env`.
3. If Basera uses the same database user, update its `MONGODB_URI` too, both locally and on Render. It stops working until you do.

If any other key was shared in a chat (Gemini, GitHub, Jira), replace it as well. **Do not change `AUTH_SECRET`**, see step 3.

## 2. Put recap on GitHub

Create an empty **private** repository on GitHub, without a README. Then in PowerShell:

```powershell
cd C:\Users\bmakh\OneDrive\Desktop\Adnan\recap
git init -b main
git add .

# Check 1: must print only server/.env.example
git ls-files | Select-String '\.env'

# Check 2: must print nothing (it lists files that contain something like a key)
git grep --cached -lE 'AIza[A-Za-z0-9_-]{20}|gh[pousr]_[A-Za-z0-9]{20}|github_pat_[A-Za-z0-9]{10}|ATATT[A-Za-z0-9]{10}|mongodb(\+srv)?://[^ /]+:[^ @]+@'
```

If `server/.env` appears, stop: run `git rm --cached server/.env`, check that `.gitignore` contains `.env`, and repeat the checks. If both checks are clean:

```powershell
git commit -m "YearTrace"
git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
git push -u origin main
```

`basera-jira-tickets.csv` is included too. Delete it first or add it to `.gitignore` if you don't want it in the repository.

## 3. Create the server on Render

Render dashboard > **New** > **Web Service** > choose the repository.

| Setting | Value |
|---|---|
| Root Directory | `server` |
| Runtime | Node |
| Region | the one closest to your Atlas cluster |
| Build Command | `npm ci --omit=dev` |
| Start Command | `node --import tsx src/index.ts` |
| Health Check Path (Advanced) | `/health` |
| Instances | 1 (active workspaces live in memory) |

Use the start command exactly as written. Starting through `npm` can stop Render's shutdown signal from reaching the server. The Node version (24) comes from `server/package.json`.

Environment variables. Paste values without quotes:

| Name | Needed | Value |
|---|---|---|
| `NODE_ENV` | yes | `production` |
| `MONGODB_URI` | yes | Atlas string with the new password |
| `MONGODB_DB` | yes | same as in `server/.env` |
| `AUTH_SECRET` | yes | **exactly the same as in `server/.env`** |
| `AUTH_MODE` | yes | same as in `server/.env` (`off` is refused) |
| `GEMINI_API_KEY` | yes | Google AI Studio key |
| `GEMINI_MODEL`, `GEMINI_REPORT_MODEL` | if set locally | same as in `server/.env` |
| `CORS_ORIGIN` | recommended | your Vercel address, added in step 5 |
| `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_CONFIG` | only for Google sign-in | same as in `server/.env` |

Don't set `PORT`; Render provides it. Leave `GEMINI_TIMEOUT_MS` unset: production uses 55 seconds per attempt, so that two attempts fit in Vercel's 120-second limit.

**Why `AUTH_SECRET` must match:** saved connections and workspaces are encrypted with it. With another value on the same database, existing users can sign in but their workspace cannot be opened. If `AUTH_SECRET` itself was ever shared, use a new secret together with a new `MONGODB_DB` name, and start with empty data.

The first deploy fails with a MongoDB connection error until step 4 is done. That is fine.

## 4. Let Render reach Atlas

1. Render > your service > **Connect** > **Outbound** tab: copy the IP ranges.
2. Atlas > **Network Access** > **Add IP Address**: add each range.
3. Render > **Manual Deploy** > **Deploy latest commit**, and wait for **Live**.

These ranges are shared by all Render services in your region, so the database password is still what protects your data. If Render shows no ranges for your service, use `0.0.0.0/0`. That lets the whole internet try to log in to the database, so use a long random password and remove the entry after the hackathon. If `0.0.0.0/0` is already in the list (Basera's guide recommends it), the ranges add no protection until you remove it, and Basera's server needs its own ranges before you do.

Open `https://YOUR-SERVICE.onrender.com/health`. It must show `{"status":"ok"}`.

## 5. Create the client on Vercel

1. In `client/vercel.json` replace `REPLACE-WITH-YOUR-BACKEND.onrender.com` with your Render host. Keep `https://` and `/api/$1`.
2. Push it:

   ```powershell
   git add client/vercel.json
   git commit -m "Set backend address"
   git push
   ```

3. Vercel > **Add New** > **Project** > import the repository > **Root Directory**: `client` > **Deploy**. Build settings come from `vercel.json`. No environment variables are needed.
4. Copy the Vercel address (no slash at the end) into `CORS_ORIGIN` on Render and save.
5. Only with Google sign-in: Firebase console > **Authentication** > **Settings** > **Authorized domains** > add the Vercel domain.

## 6. Wake the server before every demo

Render's free plan puts the server to sleep after 15 minutes without requests, and waking takes about a minute. Vercel waits up to 120 seconds, so the first request may still succeed, but it can also show an error.

**About 2 minutes before the demo, open `https://YOUR-SERVICE.onrender.com/health`, wait for `{"status":"ok"}`, then load the app.** Do it again after a break of 15 minutes. A restart also ends open demo workspaces: reload the page and load the sample data again.

## 7. Smoke test

- [ ] `https://YOUR-SERVICE.onrender.com/health` shows `{"status":"ok"}`
- [ ] `https://YOUR-APP.vercel.app/api/config` shows JSON with `"geminiConfigured":true` and `"authRequired":true`
- [ ] The demo login opens, and the sample workspace loads
- [ ] Insights, the growth plan and a chat question each return a result
- [ ] Create an account, connect GitHub, log out and in again: the connection is still there
- [ ] Render > **Manual Deploy** > **Restart service**, then sign in: the connection is still there
- [ ] An account you made locally opens its workspace (proves `AUTH_SECRET` matches)
- [ ] Render > **Logs** shows requests and no keys or passwords

## Common errors

| What you see | Cause and fix |
|---|---|
| `Server did not start: MONGODB_URI is missing` or `AUTH_SECRET is missing` | Add the variable on Render and redeploy |
| `Server did not start: ... IP that isn't whitelisted` or `Could not connect to any servers` | Step 4 is incomplete |
| `bad auth : authentication failed` | Wrong database password, or special characters in it that are not URL-encoded |
| `Cannot find package 'tsx'` | Build Command is not `npm ci --omit=dev`, or Root Directory is not `server` |
| "Your saved workspace could not be opened" | `AUTH_SECRET` differs from the one that encrypted the data |
| Every request in the app fails, but `/health` works | Placeholder or wrong host in `client/vercel.json`. Fix, push, wait for Vercel |
| 502, 504 or a Render loading page on the first request | The server was asleep, see step 6 |
| 504 after 2 minutes | Vercel's 120-second limit. Try again or sync a shorter date range |
| 429 "Too many requests" | More than 120 requests or 20 AI requests in a minute, or 10 wrong passwords for one account. Wait a minute |
| "No active session" | The server restarted during a demo login. Reload the page |

## Good to know

- Don't use the same account locally and on the deployed app at the same time with one database. Each server keeps its own copy in memory, and the last save wins.
- Render's disk is temporary. Everything that matters is in MongoDB, and logs go to Render's **Logs** page, not `server.log`.
- In production `GET /api/logs` and `POST /api/config/gemini` are switched off. Change the Gemini key on Render.
- Anyone with the link can use the demo login and spend your Gemini quota. Set a limit or budget alert in Google before sharing it widely.
- Free Render hours (750 a month) are shared by all free services in the workspace, including Basera.
- Vercel preview deployments use the same server and database as the live app.
