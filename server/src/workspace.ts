import { computeMetrics } from "./analysis/metrics.js";
import type { DateRange } from "./connectors/common.js";
import { groupInitiatives } from "./correlate/initiatives.js";
import { buildLinks } from "./correlate/links.js";
import { allActivities, forgetActivities, invalidateAnalysis, type Session, type SourceState } from "./session.js";
import { SOURCES, type Activity, type BulkPrivacy, type Metrics, type Source } from "./types.js";

export function defaultRange(): DateRange {
  const year = new Date().getFullYear();
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

export function recorrelate(session: Session): void {
  const acts = allActivities(session);
  session.links = buildLinks(acts, session.decisions);
  session.initiatives = groupInitiatives(acts, session.links);
}

export function sessionMetrics(session: Session): Metrics {
  const connected = new Set(SOURCES.filter((s) => session.sources[s]));
  return computeMetrics(allActivities(session), session.initiatives, session.range ?? defaultRange(), connected);
}

/** The groups an activity belongs to, for changing the privacy of a whole source or repository. */
const groupsOf = (a: Activity): string[] => [`source:${a.source}`, ...(a.meta.repo ? [`repo:${String(a.meta.repo)}`] : [])];

const ID_PREFIX: Record<Source, string> = { github: "GH-", jira: "JIRA-", calendar: "CAL-", files: "FILE-" };

/** Same question for an activity that isn't loaded, answered from its ID, such as "GH-PR-acme/api#12". */
function isIdInGroup(id: string, { field, value }: Pick<BulkPrivacy, "field" | "value">): boolean {
  if (field === "source") return id.startsWith(ID_PREFIX[value as Source] ?? value);
  return id.replace(/^GH-[A-Z]+-/, "").split(/[#@]/)[0] === value && id.startsWith("GH-");
}

/** An activity the user decided about keeps that choice. Otherwise it is private if its group or the connector says so. */
function withPrivacy(session: Session, a: Activity): Activity {
  const { items, groups } = session.privacy;
  return { ...a, private: items.get(a.id) ?? (a.private || groupsOf(a).some((g) => groups.has(g))) };
}

/** Replaces the data of one or more sources, and forgets AI text about activities that are private now. */
export function loadActivities(session: Session, updates: (SourceState & { source: Source })[]): void {
  const visibleBefore = new Set(allActivities(session).filter((a) => !a.private).map((a) => a.id));
  for (const { source, ...state } of updates) {
    session.sources[source] = { ...state, activities: state.activities.map((a) => withPrivacy(session, a)) };
  }
  recorrelate(session);

  const saved = JSON.stringify([session.results, session.chat, session.corrections]);
  const exposed = allActivities(session).filter(
    (a) => a.private && (visibleBefore.has(a.id) || saved.includes(JSON.stringify(a.id))),
  );
  if (exposed.length > 0) forgetActivities(session, exposed);
  else invalidateAnalysis(session);
}

export function setItemPrivacy(session: Session, activity: Activity, isPrivate: boolean): void {
  activity.private = isPrivate;
  session.privacy.items.set(activity.id, isPrivate);
}

/** Changes a whole source or repository, including items loaded later, and returns the activities that changed. */
export function setGroupPrivacy(session: Session, change: BulkPrivacy): Activity[] {
  const { field, value, private: isPrivate } = change;
  const group = `${field}:${value}`;
  const members = allActivities(session).filter((a) => groupsOf(a).includes(group));
  if (members.length === 0) return [];

  const { items, groups } = session.privacy;
  if (isPrivate) {
    groups.add(group);
    // Also covers items from another period: earlier choices to include them, and AI text that cites them
    for (const id of items.keys()) if (isIdInGroup(id, change)) items.set(id, true);
    session.results = {};
    const isClean = ({ evidenceIds }: { evidenceIds: string[] }) => !evidenceIds.some((id) => isIdInGroup(id, change));
    session.chat = session.chat.filter(({ answer }) => isClean(answer));
    session.corrections = session.corrections.filter(isClean);
  } else if (field === "repo") groups.delete(group);
  else for (const a of members) for (const g of groupsOf(a)) groups.delete(g); // a source includes its repositories
  const changed = members.filter((a) => a.private !== isPrivate);
  for (const a of members) setItemPrivacy(session, a, isPrivate);
  return changed;
}
