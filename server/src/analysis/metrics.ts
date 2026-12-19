import { SOURCES, type Activity, type Initiative, type Metrics, type MonthFacts, type Source } from "../types.js";

const emptyMonth = (month: string): MonthFacts => ({ month, github: 0, jira: 0, calendar: 0, files: 0, meetingHours: 0, weekendItems: 0 });

const roundTenth = (n: number): number => Math.round(n * 10) / 10;

function monthsBetween(from: string, to: string): string[] {
  const startYear = Number(from.slice(0, 4));
  const startMonth = Number(from.slice(5, 7));
  const endYear = Number(to.slice(0, 4));
  const endMonth = Number(to.slice(5, 7));
  if (!startYear || !startMonth || !endYear || !endMonth) return [];
  const months: string[] = [];
  let y = startYear;
  let m = startMonth;
  while ((y < endYear || (y === endYear && m <= endMonth)) && months.length < 36) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return months;
}

/** Deterministic, code-computed facts over non-private activities. Never uses AI. */
export function computeMetrics(
  allActivities: Activity[],
  initiatives: Initiative[],
  range: { from: string; to: string },
  connectedSources: ReadonlySet<Source>,
): Metrics {
  const acts = allActivities.filter((a) => !a.private);
  const repos = new Set<string>();
  const projectCounts = new Map<string, { name: string; source: Source; count: number }>();

  let prsAuthored = 0;
  let prsMerged = 0;
  let reviewsGiven = 0;
  let commits = 0;
  let ticketsAssigned = 0;
  let ticketsCompleted = 0;
  let ticketsReopened = 0;
  let meetings = 0;
  let meetingMinutes = 0;

  let notes = 0;
  let fileRecords = 0;

  const monthlyMap = new Map<string, MonthFacts>();
  for (const month of monthsBetween(range.from, range.to)) {
    monthlyMap.set(month, emptyMonth(month));
  }

  const bumpProject = (source: Source, name: string) => {
    const key = `${source}:${name}`;
    const prev = projectCounts.get(key);
    projectCounts.set(key, { name, source, count: (prev?.count ?? 0) + 1 });
  };

  for (const a of acts) {
    const month = a.ts.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(month)) {
      const bucket = monthlyMap.get(month) ?? emptyMonth(month);
      bucket[a.source]++;
      if (a.kind === "meeting") bucket.meetingHours += Number(a.meta.durationMinutes ?? 0) / 60;
      if ([0, 6].includes(new Date(a.ts).getUTCDay())) bucket.weekendItems++;
      monthlyMap.set(month, bucket);
    }

    if (a.source === "github") {
      const repo = typeof a.meta.repo === "string" ? a.meta.repo : null;
      if (repo) {
        repos.add(repo);
        bumpProject("github", repo);
      }
      if (a.kind === "pr") {
        prsAuthored++;
        if (a.meta.state === "merged") prsMerged++;
      } else if (a.kind === "review") {
        reviewsGiven++;
      } else if (a.kind === "commit") {
        commits++;
      }
    } else if (a.source === "jira") {
      const project = typeof a.meta.project === "string" ? a.meta.project : null;
      if (project) bumpProject("jira", project);
      ticketsAssigned++;
      if (a.meta.completed === true) ticketsCompleted++;
      if (typeof a.meta.reopenCount === "number" && a.meta.reopenCount > 0) ticketsReopened++;
    } else if (a.source === "files") {
      bumpProject("files", String(a.meta.file));
      if (a.kind === "note") notes++;
      else if (a.kind === "record") fileRecords++;
    }
    if (a.kind === "meeting") {
      meetings++;
      meetingMinutes += typeof a.meta.durationMinutes === "number" ? a.meta.durationMinutes : 0;
    }
  }

  const monthly = [...monthlyMap.values()]
    .map((m) => ({ ...m, meetingHours: roundTenth(m.meetingHours) }))
    .sort((x, y) => x.month.localeCompare(y.month));
  const byProject = [...projectCounts.values()].sort((x, y) => y.count - x.count).slice(0, 12);

  return {
    range,
    totals: {
      prsAuthored,
      prsMerged,
      reviewsGiven,
      commits,
      reposContributed: repos.size,
      ticketsAssigned,
      ticketsCompleted,
      ticketsReopened,
      meetings,
      meetingHours: roundTenth(meetingMinutes / 60),
      linkedInitiatives: initiatives.length,
      notes,
      fileRecords,
    },
    monthly,
    byProject,
    coverage: Object.fromEntries(
      SOURCES.map((source) => [source, connectedSources.has(source) || acts.some((a) => a.source === source)]),
    ) as Metrics["coverage"],
  };
}
