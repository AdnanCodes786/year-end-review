import { Router, type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import { buildShareMarkdown, runChat, runInsights, runReport, runYearPlan } from "./ai/prompts.js";
import { computeMetrics } from "./analysis/metrics.js";
import {
  LoginSchema,
  SignupSchema,
  authenticate,
  loginAccount,
  loginDemoAccount,
  registerAccount,
  requireSession,
  type AuthedRequest,
} from "./auth.js";
import { authRequired, config, firebaseWebConfig, isGeminiConfigured, setRuntimeGeminiKey } from "./config.js";
import { connectCalendar, fetchCalendar, type CalendarCreds } from "./connectors/calendar.js";
import type { FetchResult } from "./connectors/common.js";
import { connectGithub, fetchGithub, type GithubCreds } from "./connectors/github.js";
import { connectJira, fetchJira, type JiraCreds } from "./connectors/jira.js";
import { fetchSample } from "./connectors/sample.js";
import { groupInitiatives } from "./correlate/initiatives.js";
import { buildLinks, linkId } from "./correlate/links.js";
import { HttpError } from "./http.js";
import { log } from "./logger.js";
import { anonymousLimiter, failedLoginLimiter, userLimiter } from "./rateLimits.js";
import {
  addChatTurn,
  allActivities,
  forgetActivities,
  invalidateAnalysis,
  openSession,
  persistSession,
  type ResultKind,
  type Session,
  type SourceState,
} from "./session.js";
import {
  ChatRequestSchema,
  ConnectCalendarSchema,
  ConnectGithubSchema,
  ConnectJiraSchema,
  CreateLinkSchema,
  PatchActivitySchema,
  PatchLinkSchema,
  PrivacyBulkSchema,
  SOURCES,
  SetGeminiKeySchema,
  SyncSchema,
  type Activity,
  type ChatTurn,
  type Connection,
  type Source,
} from "./types.js";

function serializeConnections(session: Session): Connection[] {
  return SOURCES.map((source) => {
    const state = session.sources[source];
    if (!state) {
      return { source, connected: false, label: "Not connected", isSample: false, activityCount: 0 };
    }
    return {
      source,
      connected: true,
      label: state.label,
      isSample: state.isSample,
      activityCount: state.activities.length,
      ...(state.error ? { error: state.error } : {}),
    };
  });
}

function defaultRange(): { from: string; to: string } {
  const year = new Date().getFullYear();
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

function connectedSourceSet(session: Session): Set<Source> {
  return new Set(SOURCES.filter((s) => Boolean(session.sources[s])));
}

function recorrelate(session: Session): void {
  const acts = allActivities(session);
  session.links = buildLinks(acts, session.decisions);
  session.initiatives = groupInitiatives(acts, session.links, session.initiativeNames);
}

function sessionMetrics(session: Session) {
  return computeMetrics(
    allActivities(session),
    session.initiatives,
    session.range ?? defaultRange(),
    connectedSourceSet(session),
  );
}

/** Stores a freshly connected source with its activities, and returns the connection for the client. */
function saveSource(
  session: Session,
  source: Source,
  state: Pick<SourceState, "label" | "creds">,
  fetched: FetchResult,
): Connection & { warnings: string[] } {
  // Reconnecting must not expose items the user already marked private
  const priorPrivacy = new Map(allActivities(session).map((a) => [a.id, a.private]));
  const activities = fetched.activities.map((a) => ({ ...a, private: priorPrivacy.get(a.id) ?? a.private }));
  session.sources[source] = { ...state, isSample: false, activities };
  recorrelate(session);
  invalidateAnalysis(session);
  return { ...serializeConnections(session).find((c) => c.source === source)!, warnings: fetched.warnings };
}

/** The range sent with a connect request, else the session's range, else this year. */
function connectRange(session: Session, input: { from?: string | undefined; to?: string | undefined }) {
  return input.from && input.to && input.from <= input.to
    ? { from: input.from, to: input.to }
    : (session.range ?? defaultRange());
}

const wrap =
  (fn: (req: AuthedRequest, res: Response) => Promise<void> | void) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res)).catch(next);
  };

/** Server-wide tools that are fine on your own computer but not on a shared server. */
const localOnly = (_req: Request, _res: Response, next: NextFunction): void => {
  next(config.isProduction ? new HttpError(404, "Not available on this server.") : undefined);
};

export const apiRouter = Router();

/* ---- Public config & local auth endpoints ------------------------- */

apiRouter.get("/config", anonymousLimiter, (_req, res) => {
  res.json({
    authRequired,
    authMode: config.authMode,
    geminiConfigured: isGeminiConfigured(),
    firebase: firebaseWebConfig(),
  });
});

apiRouter.post(
  "/auth/signup",
  anonymousLimiter,
  wrap(async (req, res) => {
    const body = SignupSchema.parse(req.body);
    res.status(201).json(await registerAccount(body));
  }),
);

apiRouter.post(
  "/auth/login",
  anonymousLimiter,
  failedLoginLimiter,
  wrap(async (req, res) => {
    const body = LoginSchema.parse(req.body);
    res.json(await loginAccount(body));
  }),
);

apiRouter.post(
  "/auth/demo",
  anonymousLimiter,
  wrap((_req, res) => {
    res.json(loginDemoAccount());
  }),
);

/* ---- Authenticated routes ----------------------------------------- */

apiRouter.use((req, res, next) => {
  void authenticate(req, res, (err?: unknown) => {
    if (err) void anonymousLimiter(req, res, (limitErr?: unknown) => next(limitErr ?? err));
    else next();
  });
});
apiRouter.use(userLimiter);

apiRouter.get(
  "/auth/me",
  wrap((req, res) => {
    res.json({
      user: {
        uid: req.uid,
        name: req.userName ?? req.email ?? "Engineer",
        email: req.email ?? "",
      },
    });
  }),
);

apiRouter.get(
  "/logs",
  localOnly,
  wrap((req, res) => {
    const since = Number(req.query.since ?? 0);
    res.json({ entries: log.recent(Number.isFinite(since) ? since : 0), filePath: log.filePath });
  }),
);

apiRouter.post(
  "/session",
  wrap(async (req, res) => {
    const session = await openSession(req.uid);
    await persistSession(session);
    res.status(201).json({ sessionId: session.id });
  }),
);

apiRouter.post(
  "/config/gemini",
  localOnly,
  wrap((req, res) => {
    const { apiKey } = SetGeminiKeySchema.parse(req.body);
    setRuntimeGeminiKey(apiKey);
    res.json({ geminiConfigured: isGeminiConfigured() });
  }),
);

/* ---- Session-scoped routes ---------------------------------------- */

apiRouter.use(requireSession);

// Save the workspace before answering any request that may have changed it
apiRouter.use((req, res, next) => {
  if (req.method !== "GET") {
    const send = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode >= 400) return send(body);
      void persistSession((req as AuthedRequest).session!).then(() => send(body));
      return res;
    };
  }
  next();
});

apiRouter.get(
  "/connections",
  wrap((req, res) => {
    res.json(serializeConnections(req.session!));
  }),
);

apiRouter.post(
  "/connect/github",
  wrap(async (req, res) => {
    const session = req.session!;
    const input = ConnectGithubSchema.parse(req.body);
    const { login, token, label } = await connectGithub(input);
    const creds: GithubCreds = { login, ...(token ? { token } : {}) };
    const range = connectRange(session, input);
    const fetched = await fetchGithub(creds, range);
    session.range = range;
    res.json(saveSource(session, "github", { label, creds }, fetched));
  }),
);

apiRouter.post(
  "/connect/jira",
  wrap(async (req, res) => {
    const session = req.session!;
    const input = ConnectJiraSchema.parse(req.body);
    const { baseUrl, auth, accountId, label } = await connectJira(input);
    const creds: JiraCreds = { baseUrl, auth, accountId };
    const range = connectRange(session, input);
    const fetched = await fetchJira(creds, range);
    session.range = range;
    res.json(saveSource(session, "jira", { label, creds }, fetched));
  }),
);

apiRouter.post(
  "/connect/calendar",
  wrap(async (req, res) => {
    const session = req.session!;
    const input = ConnectCalendarSchema.parse(req.body);
    const { accessToken, email, label } = await connectCalendar(input.accessToken);
    const creds: CalendarCreds = { accessToken, email };
    const range = connectRange(session, input);
    const fetched = await fetchCalendar(creds, range);
    session.range = range;
    res.json(saveSource(session, "calendar", { label, creds }, fetched));
  }),
);

apiRouter.post(
  "/connect/sample",
  wrap((req, res) => {
    const session = req.session!;
    if (SOURCES.some((s) => session.sources[s] && !session.sources[s].isSample)) {
      throw new HttpError(409, "Sample data would replace your real connections. Disconnect them first if you want to load it.");
    }
    const range = session.range ?? { from: "2026-01-01", to: "2026-12-31" };
    session.range = range;
    const { activities } = fetchSample(range);
    session.sources.github = {
      label: "Alex Rivera · acme/* (sample)",
      isSample: true,
      activities: activities.filter((a) => a.source === "github"),
    };
    session.sources.jira = {
      label: "acme.atlassian.net (sample)",
      isSample: true,
      activities: activities.filter((a) => a.source === "jira"),
    };
    session.sources.calendar = {
      label: "alex.rivera@acme.dev (sample Meet)",
      isSample: true,
      activities: activities.filter((a) => a.source === "calendar"),
    };
    recorrelate(session);
    invalidateAnalysis(session);
    res.json(serializeConnections(session));
  }),
);

apiRouter.delete(
  "/connect/:source",
  wrap((req, res) => {
    const source = req.params.source as Source;
    if (!SOURCES.includes(source)) throw new HttpError(400, "Unknown source");
    const removed = req.session!.sources[source]?.activities ?? [];
    delete req.session!.sources[source];
    recorrelate(req.session!);
    forgetActivities(req.session!, removed);
    res.json(serializeConnections(req.session!));
  }),
);

apiRouter.post(
  "/sync",
  wrap(async (req, res) => {
    const session = req.session!;
    const range = SyncSchema.parse(req.body);
    session.range = range;
    const priorPrivacy = new Map(allActivities(session).map((a) => [a.id, a.private]));
    const warnings: string[] = [];

    const sampleCache = Object.values(session.sources).some((s) => s?.isSample) ? fetchSample(range) : null;
    if (sampleCache) warnings.push(...sampleCache.warnings);

    for (const source of SOURCES) {
      const state = session.sources[source];
      if (!state) continue;
      try {
        let fetched;
        if (state.isSample && sampleCache) {
          fetched = { activities: sampleCache.activities.filter((a) => a.source === source), warnings: [] };
        } else if (source === "github") {
          fetched = await fetchGithub(state.creds as GithubCreds, range);
        } else if (source === "jira") {
          fetched = await fetchJira(state.creds as JiraCreds, range);
        } else {
          fetched = await fetchCalendar(state.creds as CalendarCreds, range);
        }
        state.activities = fetched.activities.map((a) => ({
          ...a,
          private: priorPrivacy.get(a.id) ?? a.private,
        }));
        delete state.error;
        warnings.push(...fetched.warnings);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Sync failed";
        state.error = msg;
        warnings.push(`${source}: ${msg}`);
      }
    }

    recorrelate(session);
    invalidateAnalysis(session);
    res.json({
      activities: allActivities(session).length,
      links: session.links.filter((l) => l.status !== "rejected").length,
      initiatives: session.initiatives.length,
      warnings: [...new Set(warnings)],
    });
  }),
);

apiRouter.get(
  "/activities",
  wrap((req, res) => {
    const source = typeof req.query.source === "string" ? req.query.source : "";
    const kind = typeof req.query.kind === "string" ? req.query.kind : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const list = allActivities(req.session!)
      .filter(
        (a) =>
          (!source || a.source === source) &&
          (!kind || a.kind === kind) &&
          (!q || a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q) || a.id.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.ts.localeCompare(b.ts));
    res.json(list);
  }),
);

apiRouter.patch(
  "/activities/:id",
  wrap((req, res) => {
    const session = req.session!;
    const body = PatchActivitySchema.parse(req.body);
    const id = decodeURIComponent(String(req.params.id ?? ""));
    const target = allActivities(session).find((a) => a.id === id);
    if (!target) throw new HttpError(404, "Activity not found");
    target.private = body.private;
    recorrelate(session);
    if (body.private) forgetActivities(session, [target]);
    else invalidateAnalysis(session);
    res.json(target);
  }),
);

apiRouter.post(
  "/privacy/bulk",
  wrap((req, res) => {
    const session = req.session!;
    const body = PrivacyBulkSchema.parse(req.body);
    const changed: Activity[] = [];
    for (const a of allActivities(session)) {
      const match =
        (body.field === "source" && a.source === body.value) ||
        (body.field === "repo" && a.meta.repo === body.value);
      if (match && a.private !== body.private) {
        a.private = body.private;
        changed.push(a);
      }
    }
    if (changed.length > 0) {
      recorrelate(session);
      if (body.private) forgetActivities(session, changed);
      else invalidateAnalysis(session);
    }
    res.json({ updated: changed.length });
  }),
);

apiRouter.get(
  "/links",
  wrap((req, res) => {
    res.json(req.session!.links);
  }),
);

apiRouter.patch(
  "/links/:id",
  wrap((req, res) => {
    const session = req.session!;
    const body = PatchLinkSchema.parse(req.body);
    const id = decodeURIComponent(String(req.params.id ?? ""));
    const existing = session.links.find((l) => l.id === id);
    if (!existing) throw new HttpError(404, "Link not found");
    if (body.status === "auto") session.decisions.delete(id);
    else session.decisions.set(id, body.status);
    recorrelate(session);
    invalidateAnalysis(session);
    res.json({ links: session.links, initiatives: session.initiatives });
  }),
);

apiRouter.post(
  "/links",
  wrap((req, res) => {
    const session = req.session!;
    const { from, to } = CreateLinkSchema.parse(req.body);
    if (from === to) throw new HttpError(400, "Cannot link an activity to itself");
    const acts = allActivities(session);
    const a = acts.find((x) => x.id === from);
    const b = acts.find((x) => x.id === to);
    if (!a || !b) throw new HttpError(404, "One or both activities do not exist");
    if (a.private || b.private) throw new HttpError(400, "Cannot link a private activity");
    session.decisions.set(linkId(from, to), "manual");
    recorrelate(session);
    invalidateAnalysis(session);
    res.json({ links: session.links, initiatives: session.initiatives });
  }),
);

apiRouter.get(
  "/initiatives",
  wrap((req, res) => {
    res.json(req.session!.initiatives);
  }),
);

apiRouter.get(
  "/metrics",
  wrap((req, res) => {
    res.json(sessionMetrics(req.session!));
  }),
);

const GENERATORS = { insights: runInsights, report: runReport, plan: runYearPlan } satisfies Record<ResultKind, unknown>;

async function generate(session: Session, kind: ResultKind): Promise<unknown> {
  // Data may change while the model is writing. If activities are made private meanwhile, `session.results`
  // is replaced, so this result lands in the discarded object and is never saved.
  const { dataVersion, results } = session;
  const data = await GENERATORS[kind](allActivities(session), session.initiatives, sessionMetrics(session));
  results[kind] = { data, dataVersion };
  return data;
}

const isFresh = (session: Session, kind: ResultKind): boolean =>
  session.results[kind]?.dataVersion === session.dataVersion;

for (const kind of Object.keys(GENERATORS) as ResultKind[]) {
  // The saved result, if any. Never calls the model.
  apiRouter.get(
    `/${kind}`,
    wrap((req, res) => {
      const session = req.session!;
      const saved = session.results[kind];
      res.json({ data: saved?.data ?? null, stale: saved !== undefined && !isFresh(session, kind) });
    }),
  );

  apiRouter.post(
    `/${kind}`,
    wrap(async (req, res) => {
      const session = req.session!;
      const reuse = req.query.refresh !== "1" && isFresh(session, kind);
      res.json(reuse ? session.results[kind]!.data : await generate(session, kind));
    }),
  );
}

apiRouter.get(
  "/chat",
  wrap((req, res) => {
    res.json(req.session!.chat);
  }),
);

apiRouter.post(
  "/chat",
  wrap(async (req, res) => {
    const session = req.session!;
    const { question } = ChatRequestSchema.parse(req.body);
    const { results } = session;
    const answer = await runChat(question, session.chat, allActivities(session), session.initiatives, sessionMetrics(session));
    const turn: ChatTurn = { question, answer, askedAt: new Date().toISOString() };
    // Replaced results mean activities were made private meanwhile, and this answer may mention them.
    if (session.results === results) addChatTurn(session, turn);
    res.json(turn);
  }),
);

apiRouter.delete(
  "/chat",
  wrap((req, res) => {
    req.session!.chat = [];
    res.json([]);
  }),
);

apiRouter.post(
  "/share",
  wrap(async (req, res) => {
    const session = req.session!;
    const acts = allActivities(session);
    const metrics = sessionMetrics(session);
    type ReportData = Awaited<ReturnType<typeof runReport>>;
    let report: ReportData;
    if (isFresh(session, "report")) {
      report = session.results.report!.data as ReportData;
    } else if (isGeminiConfigured()) {
      report = (await generate(session, "report")) as ReportData;
    } else {
      // Allows testing shareable measured summary + leak check even before GEMINI_API_KEY is added
      report = {
        summary: "AI narrative unavailable (GEMINI_API_KEY not configured); showing measured overview only.",
        sections: [],
        insufficientEvidence: ["AI interpretation skipped because GEMINI_API_KEY is not configured."],
        droppedItems: 0,
      };
    }
    res.json(buildShareMarkdown(report, acts, metrics));
  }),
);

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const msg = first?.message ?? "Invalid request payload";
    log.warn("error", `${req.method} ${req.originalUrl} validation failed: ${msg}`);
    res.status(400).json({ error: msg });
    return;
  }
  if (err instanceof HttpError) {
    log.warn("error", `${req.method} ${req.originalUrl} -> ${err.status}: ${err.message}`);
    res.status(err.status).json({ error: err.message });
    return;
  }
  log.error("error", `${req.method} ${req.originalUrl} unhandled: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  res.status(500).json({ error: "Internal server error" });
}
