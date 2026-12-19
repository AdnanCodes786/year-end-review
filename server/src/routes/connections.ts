import { Router } from "express";
import { connectCalendar, fetchCalendar, type CalendarCreds } from "../connectors/calendar.js";
import type { DateRange, FetchResult } from "../connectors/common.js";
import { fetchFiles, filesLabel, mergeEntries, parseFile, type FileCreds } from "../connectors/files.js";
import { connectGithub, fetchGithub, type GithubCreds } from "../connectors/github.js";
import { connectJira, fetchJira, type JiraCreds } from "../connectors/jira.js";
import { fetchSample } from "../connectors/sample.js";
import { HttpError } from "../http.js";
import { allActivities, forgetActivities, type Session, type SourceState } from "../session.js";
import {
  ConnectCalendarSchema,
  ConnectGithubSchema,
  ConnectJiraSchema,
  ImportSchema,
  SOURCES,
  SyncSchema,
  type Activity,
  type Connection,
  type Source,
} from "../types.js";
import { defaultRange, loadActivities, recorrelate } from "../workspace.js";
import { wrap } from "./helpers.js";

export const connectionRoutes = Router();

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

/** Stores a freshly connected source with its activities, and returns the connection for the client. */
function saveSource(
  session: Session,
  source: Source,
  state: Pick<SourceState, "label" | "creds">,
  fetched: FetchResult,
): Connection & { warnings: string[] } {
  loadActivities(session, [{ ...state, source, isSample: false, activities: fetched.activities }]);
  return { ...serializeConnections(session).find((c) => c.source === source)!, warnings: fetched.warnings };
}

/**
 * The period to load for a new connection. If another source is loaded, its period is used so that all
 * data covers the same dates. Otherwise it is the range in the request, else the session's, else this year.
 */
function connectRange(session: Session, source: Source, input: { from?: string | undefined; to?: string | undefined }): DateRange {
  const othersLoaded = SOURCES.some((s) => s !== source && session.sources[s]);
  if (session.range && othersLoaded) return session.range;
  return input.from && input.to && input.from <= input.to
    ? { from: input.from, to: input.to }
    : (session.range ?? defaultRange());
}

connectionRoutes.get(
  "/connections",
  wrap((req, res) => {
    res.json(serializeConnections(req.session!));
  }),
);

connectionRoutes.post(
  "/connect/github",
  wrap(async (req, res) => {
    const session = req.session!;
    const input = ConnectGithubSchema.parse(req.body);
    const { login, token, label } = await connectGithub(input);
    const creds: GithubCreds = { login, ...(token ? { token } : {}) };
    const range = connectRange(session, "github", input);
    const fetched = await fetchGithub(creds, range);
    session.range = range;
    res.json(saveSource(session, "github", { label, creds }, fetched));
  }),
);

connectionRoutes.post(
  "/connect/jira",
  wrap(async (req, res) => {
    const session = req.session!;
    const input = ConnectJiraSchema.parse(req.body);
    const { baseUrl, auth, accountId, label } = await connectJira(input);
    const creds: JiraCreds = { baseUrl, auth, accountId };
    const range = connectRange(session, "jira", input);
    const fetched = await fetchJira(creds, range);
    session.range = range;
    res.json(saveSource(session, "jira", { label, creds }, fetched));
  }),
);

connectionRoutes.post(
  "/connect/calendar",
  wrap(async (req, res) => {
    const session = req.session!;
    const input = ConnectCalendarSchema.parse(req.body);
    const { accessToken, email, label } = await connectCalendar(input.accessToken);
    const creds: CalendarCreds = { accessToken, email };
    const range = connectRange(session, "calendar", input);
    const fetched = await fetchCalendar(creds, range);
    session.range = range;
    res.json(saveSource(session, "calendar", { label, creds }, fetched));
  }),
);

/** The whole years the entries cover, at most the latest three. */
function yearsOf(entries: Activity[]): DateRange {
  const years = entries.map((a) => Number(a.ts.slice(0, 4))).sort((a, b) => a - b);
  const last = years.at(-1)!;
  return { from: `${Math.max(years[0]!, last - 2)}-01-01`, to: `${last}-12-31` };
}

connectionRoutes.post(
  "/import",
  wrap((req, res) => {
    const session = req.session!;
    const { activities, warnings } = parseFile(ImportSchema.parse(req.body));
    const current = session.sources.files;
    const earlier = current && !current.isSample ? (current.creds as FileCreds).entries : [];
    const entries = mergeEntries(earlier, activities);

    // Files alone decide the period. Next to other sources they follow the period that is loaded.
    const othersLoaded = SOURCES.some((s) => s !== "files" && session.sources[s]);
    const range = othersLoaded ? (session.range ?? defaultRange()) : yearsOf(entries);
    const fetched = fetchFiles({ entries }, range);
    const outside = entries.length - fetched.activities.length;
    if (outside > 0) {
      warnings.push(`${outside} entries are dated outside ${range.from} to ${range.to}. Change the period and sync to include them.`);
    }
    session.range = range;
    const connection = saveSource(session, "files", { label: filesLabel(entries), creds: { entries } }, { ...fetched, warnings });
    res.json({ ...connection, range });
  }),
);

const SAMPLE_LABELS: Record<Source, string> = {
  github: "Alex Rivera · acme/* (sample)",
  jira: "acme.atlassian.net (sample)",
  calendar: "alex.rivera@acme.dev (sample Meet)",
  files: "journal-2026.md, expenses-2026.csv (sample)",
};

connectionRoutes.post(
  "/connect/sample",
  wrap((req, res) => {
    const session = req.session!;
    if (SOURCES.some((s) => session.sources[s] && !session.sources[s].isSample)) {
      throw new HttpError(409, "Sample data would replace your real connections. Disconnect them first if you want to load it.");
    }
    const range = session.range ?? { from: "2026-01-01", to: "2026-12-31" };
    session.range = range;
    const { activities } = fetchSample(range);
    loadActivities(
      session,
      SOURCES.map((source) => ({
        source,
        label: SAMPLE_LABELS[source],
        isSample: true,
        activities: activities.filter((a) => a.source === source),
      })),
    );
    res.json(serializeConnections(session));
  }),
);

connectionRoutes.delete(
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

async function fetchSource(source: Source, state: SourceState, range: DateRange): Promise<FetchResult> {
  if (state.isSample) {
    const { activities, warnings } = fetchSample(range);
    return { activities: activities.filter((a) => a.source === source), warnings };
  }
  switch (source) {
    case "github":
      return fetchGithub(state.creds as GithubCreds, range);
    case "jira":
      return fetchJira(state.creds as JiraCreds, range);
    case "calendar":
      return fetchCalendar(state.creds as CalendarCreds, range);
    case "files":
      return fetchFiles(state.creds as FileCreds, range);
  }
}

connectionRoutes.post(
  "/sync",
  wrap(async (req, res) => {
    const session = req.session!;
    const range = SyncSchema.parse(req.body);
    const connected = SOURCES.filter((source) => session.sources[source]);
    const warnings: string[] = [];

    const loaded = await Promise.all(
      connected.map(async (source) => {
        const state = session.sources[source]!;
        try {
          const fetched = await fetchSource(source, state, range);
          return { source, state, fetched };
        } catch (err) {
          return { source, state, error: err instanceof Error ? err.message : "Sync failed" };
        }
      }),
    );

    const updates = [];
    for (const { source, state, fetched, error } of loaded) {
      if (session.sources[source] !== state) continue; // disconnected or reconnected meanwhile
      if (fetched) {
        const { error: _solved, ...rest } = state;
        updates.push({ ...rest, source, activities: fetched.activities });
        warnings.push(...fetched.warnings);
      } else {
        state.error = error; // the activities of the last successful sync stay
        warnings.push(`${source}: ${error}`);
      }
    }
    // If every source failed, the data still covers the previous period
    if (updates.length > 0 || connected.length === 0) session.range = range;
    loadActivities(session, updates);

    res.json({
      activities: allActivities(session).length,
      links: session.links.filter((l) => l.status !== "rejected").length,
      initiatives: session.initiatives.length,
      warnings: [...new Set(warnings)],
    });
  }),
);
