import { config } from "../config.js";
import { quarterFacts, quarterOf } from "../analysis/signals.js";
import { capConfidence, validIds, verifyFinding, verifyFindings, verifyInsights, verifyReport } from "../evidence.js";
import { HttpError } from "../http.js";
import { analyzable } from "../privacy.js";
import {
  ChatAnswerSchema,
  InsightsSchema,
  ReportSchema,
  YearPlanSchema,
  type Activity,
  type ChatAnswer,
  type ChatTurn,
  type Correction,
  type Finding,
  type Initiative,
  type Metrics,
  type YearPlanGoal,
} from "../types.js";
import { cleanFinding, cleanText, inventedNumbers } from "./cleanup.js";
import { type AiContext, buildContext } from "./context.js";
import { generateStructured } from "./gemini.js";

/** Cleans verified findings and drops those containing invented numbers. */
function cleanFindings<T extends Omit<Finding, "confidence">>(list: T[], ctx: AiContext): { kept: T[]; dropped: number } {
  const kept = list.map((f) => cleanFinding(f, ctx)).filter((f): f is Awaited<T> & T => f !== null);
  return { kept, dropped: list.length - kept.length };
}

/** A summary has no evidence list, so one with an invented number is replaced by the measured facts. */
function cleanSummary(text: string, ctx: AiContext, { totals, range }: Metrics): string {
  if (inventedNumbers(text, ctx).length === 0) return cleanText(text, ctx.shown);
  return `Between ${range.from} and ${range.to} you authored ${totals.prsAuthored} pull requests and ${totals.commits} commits, completed ${totals.ticketsCompleted} of ${totals.ticketsAssigned} Jira tickets and had ${totals.meetings} meetings. Your own notes and files add ${totals.notes + totals.fileRecords} entries.`;
}

export async function runInsights(activities: Activity[], initiatives: Initiative[], metrics: Metrics, corrections: Correction[] = []) {
  const publicActs = analyzable(activities);
  if (publicActs.length === 0) {
    throw new HttpError(400, "No non-private activities available to analyse. Sync at least one source first.");
  }
  const ctx = buildContext(publicActs, initiatives, metrics, corrections);
  const raw = await generateStructured({
    schema: InsightsSchema,
    prompt: `${ctx.text}

Produce an evidence-backed 5-dimensional analysis of this person's year, covering ALL five keys in exact order:
1. "contribution" (GitHub PRs, commits, significant features/fixes delivered)
2. "execution" (Jira delivery, completion vs WIP, blockers, reopened or delayed work)
3. "collaboration" (Google Meet discussions, workshops, design reviews, pairing, PR reviews)
4. "quality" (Bug fixes, recurring technical issues such as flaky tests or retries, review ownership, follow-through)
5. "growth" (New technologies explored, rising complexity, architectural ownership)
Use the user's own notes and files in whichever dimension they fit. They show how the year felt, which the tools can't.

For each dimension:
- Provide up to 4 specific findings, and only those the evidence supports. An empty list is fine.
- Set confidence ("high" requires >=3 distinct activity IDs; "medium" >=2; "thin" for 1 or tentative patterns) and write an honest caveat when applicable.
- Populate insufficientEvidence with specific topics that cannot be evaluated (especially if a source is disconnected, months have no data, or meeting notes only show metadata).`,
  });
  const verified = verifyInsights(raw, ctx.shown);
  let { droppedFindings } = verified;
  const dimensions = verified.dimensions.map((d) => {
    const { kept, dropped } = cleanFindings(d.findings, ctx);
    droppedFindings += dropped;
    return { ...d, findings: kept, insufficientEvidence: d.insufficientEvidence.map((t) => cleanText(t, ctx.shown)) };
  });
  return { dimensions, droppedFindings };
}

export async function runReport(activities: Activity[], initiatives: Initiative[], metrics: Metrics, corrections: Correction[] = []) {
  const publicActs = analyzable(activities);
  if (publicActs.length === 0) {
    throw new HttpError(400, "No non-private activities available to generate a Year-in-Review report.");
  }
  const ctx = buildContext(publicActs, initiatives, metrics, corrections);
  const raw = await generateStructured({
    schema: ReportSchema,
    model: config.geminiReportModel,
    prompt: `${ctx.text}

Write this person's Year in Review as a story of their year.
Include:
- summary: A grounded 3-5 sentence story of the year in time order: how it started, what changed it, and where it ended. Acknowledge coverage limits.
- sections: Include ALL 8 section keys in order:
  1. "contributions" (Key engineering deliveries)
  2. "initiatives" (End-to-end cross-platform journeys connecting Jira, meetings, and GitHub PRs)
  3. "collaboration" (Design reviews, pairing, workshops, code reviews)
  4. "execution" (Delivery cadence, WIP/blockers, reopened tickets)
  5. "growth" (New skills, technical ownership, architectural maturity)
  6. "challenges" (Recurring friction, flaky tests, external blockers)
  7. "improvements" (Constructive areas to strengthen)
  8. "recommendations" (Realistic, actionable focus areas for next year tied to actual evidence from this year)
Every item must cite activity IDs in evidenceIds. Leave a section empty when nothing supports it, and don't repeat the same point in two sections.
- insufficientEvidence: Plain statements of where evidence is missing or thin.`,
  });
  const verified = verifyReport(raw, ctx.shown);
  let { droppedItems } = verified;
  const sections = verified.sections.map((s) => {
    const { kept, dropped } = cleanFindings(s.items, ctx);
    droppedItems += dropped;
    return { ...s, items: kept };
  });
  return {
    summary: cleanSummary(verified.summary, ctx, metrics),
    sections,
    insufficientEvidence: verified.insufficientEvidence.map((t) => cleanText(t, ctx.shown)),
    droppedItems,
  };
}

export async function runYearPlan(activities: Activity[], initiatives: Initiative[], metrics: Metrics, corrections: Correction[] = []) {
  const publicActs = analyzable(activities);
  if (publicActs.length === 0) {
    throw new HttpError(400, "No non-private activities available yet. Connect a source or add your own notes first.");
  }
  const ctx = buildContext(publicActs, initiatives, metrics, corrections);
  const quarters = quarterFacts(publicActs, metrics.range);
  const raw = await generateStructured({
    schema: YearPlanSchema,
    model: config.geminiReportModel,
    prompt: `${ctx.text}

Write a year-long review of this person's work, then a plan for the year after ${metrics.range.to.slice(0, 4)} that follows from it.

Work in this order:
1. Read the Jira tickets to see what the tasks were, the GitHub work to see what was built, the meetings to see what was discussed, and the user's notes and files to see what they thought and felt.
2. Use LINKED WORK to connect them. Only connect items yourself when their text clearly names the same thing.
3. Decide what went wrong, starting from POSSIBLE MISTAKES OR FRICTION.
4. Build the plan from those mistakes and from unfinished work.

Fields:
- headline: one plain sentence saying what this year was mainly about.
- yearSummary: 3 to 5 sentences on the whole year: what was built, how the work moved between tickets, code and meetings, and the most important thing to improve.
- quarterReviews: one entry for each of these quarters that has activity: ${quarters.map((q) => q.quarter).join(", ")}. In 1 or 2 sentences, say what happened. Cite only activities dated in that quarter.
- workDone: the specific things done this year. Each entry covers ONE feature, fix or topic, and its title names it, like "Single-page checkout redesign". Never write a catch-all entry such as "Jira tasks handled" or "Pull requests and code". In "text", say what the task was, what was done and its current state. Group only items about the same feature. Aim for:
  - source "jira": 3 to 6 entries on tasks from tickets
  - source "github": 3 to 6 entries on what was built or changed
  - source "calendar": 2 to 4 entries on which meetings were held and their topic
  - source "files": up to 4 entries on things only the user's notes or files show
  Write fewer when the data has fewer distinct topics. Each entry must cite activities from its own source.
- strengthsObserved: up to 3 things that clearly worked well.
- turningPoints: up to 3 moments after which the year went differently, such as a launch, a setback or a change of focus. In "text", say what was different before and after. Cite activities from both sides when they exist.
- blindSpots: up to 3 patterns this person may not have noticed, such as a problem that keeps returning, work they rarely do, or a gap between what their notes say and what the other data shows. Don't repeat an entry from mistakes.
- mistakes: up to 5 things that went wrong or could have gone better, such as reopened or unfinished tickets, repeated fixes, abandoned pull requests, skipped review or unclear commit messages. In "text", say what happened. In "improvement", give one specific change. A rule match is not a mistake by itself: an ordinary open ticket is just remaining work. Don't blame, and don't invent mistakes to fill the list.
- quarterlyRoadmap: one goal each for Q1, Q2, Q3 and Q4 of next year. Put unfinished work and the biggest mistakes first. In "rationale", name the mistake or unfinished work from this year that the goal comes from. Give 2 to 4 concreteSteps, each a task that can be checked off. Don't promise measurable results the data can't support.
- insufficientEvidence: what this data can't tell, in plain words.`,
  });

  const work = cleanFindings(
    raw.workDone.flatMap((item) => {
      const own = ctx.shown.filter((a) => a.source === item.source);
      const ids = validIds(item.evidenceIds, own);
      return ids.length > 0 ? [{ ...item, evidenceIds: ids }] : [];
    }),
    ctx,
  );
  const strengths = cleanFindings(verifyFindings(raw.strengthsObserved, ctx.shown).kept, ctx);
  const turningPoints = cleanFindings(verifyFindings(raw.turningPoints, ctx.shown).kept, ctx);
  const blindSpots = cleanFindings(verifyFindings(raw.blindSpots, ctx.shown).kept, ctx);
  const mistakes = cleanFindings(
    raw.mistakes.flatMap((m) => {
      const verified = verifyFinding(m, ctx.shown);
      return verified ? [{ ...m, ...verified, improvement: cleanText(m.improvement, ctx.shown) }] : [];
    }),
    ctx,
  );
  const quarterlyRoadmap = raw.quarterlyRoadmap.flatMap((goal): YearPlanGoal[] => {
    const ids = validIds(goal.evidenceIds, ctx.shown);
    if (ids.length === 0 || inventedNumbers(goal.rationale, ctx).length > 0) return [];
    return [
      {
        ...goal,
        title: cleanText(goal.title, ctx.shown),
        focusArea: cleanText(goal.focusArea, ctx.shown),
        rationale: cleanText(goal.rationale, ctx.shown),
        concreteSteps: goal.concreteSteps.map((s) => cleanText(s, ctx.shown)),
        evidenceIds: ids,
        confidence: capConfidence(goal.confidence, ids.length),
      },
    ];
  });

  // The counts come from code. The AI text is used only if it cites work from that same quarter.
  const timeline = quarters.map((facts) => {
    const review = raw.quarterReviews.find((r) => r.quarter === facts.quarter);
    const inQuarter = ctx.shown.filter((a) => quarterOf(a.ts) === facts.quarter);
    const evidence = review ? validIds(review.evidenceIds, inQuarter) : [];
    const usable = review && evidence.length > 0 && inventedNumbers(review.summary, ctx).length === 0;
    return { ...facts, summary: usable ? cleanText(review.summary, ctx.shown) : null, evidenceIds: usable ? evidence : [] };
  });

  const count = (...lists: unknown[][]): number => lists.reduce((sum, list) => sum + list.length, 0);
  const claims = count(raw.workDone, raw.strengthsObserved, raw.turningPoints, raw.blindSpots, raw.mistakes, raw.quarterlyRoadmap);
  const kept = count(work.kept, strengths.kept, turningPoints.kept, blindSpots.kept, mistakes.kept, quarterlyRoadmap);
  return {
    headline: inventedNumbers(raw.headline, ctx).length > 0 ? "Your year in review" : cleanText(raw.headline, ctx.shown),
    yearSummary: cleanSummary(raw.yearSummary, ctx, metrics),
    timeline,
    workDone: work.kept,
    strengthsObserved: strengths.kept,
    turningPoints: turningPoints.kept,
    blindSpots: blindSpots.kept,
    mistakes: mistakes.kept,
    quarterlyRoadmap,
    insufficientEvidence: raw.insufficientEvidence.map((t) => cleanText(t, ctx.shown)),
    droppedItems: claims - kept,
  };
}

/** Earlier questions and answers sent along, so follow-ups make sense. */
const MAX_CONTEXT_TURNS = 12;

export async function runChat(
  question: string,
  previous: ChatTurn[],
  activities: Activity[],
  initiatives: Initiative[],
  metrics: Metrics,
  corrections: Correction[] = [],
): Promise<ChatAnswer> {
  const publicActs = analyzable(activities);
  if (publicActs.length === 0) {
    return {
      answer: "There are no synced non-private activities yet. Connect a source, add your own notes, or load the sample workspace first.",
      evidenceIds: [],
      confidence: "thin",
      thinEvidence: true,
    };
  }
  const ctx = buildContext(publicActs, initiatives, metrics, corrections);
  const history = previous
    .slice(-MAX_CONTEXT_TURNS)
    .map((t) => `USER: ${t.question}\n\nASSISTANT: ${t.answer.answer}`)
    .join("\n\n");
  const raw = await generateStructured({
    schema: ChatAnswerSchema,
    prompt: `${ctx.text}

EARLIER CONVERSATION:
${history || "(none)"}

USER: ${question}

Respond to this last USER message:
- Answer the question in the first sentence, then give the reasons. Keep it under 150 words unless the user asks for detail. Separate paragraphs with a blank line.
- Put the IDs of every activity you rely on in evidenceIds.
- If the data doesn't contain the answer, say what is missing instead of guessing.
- If the user challenges or disagrees with a previous conclusion, re-examine the activities honestly: concede and revise your interpretation if their point holds or the evidence is thin, or respectfully show the contradicting activities if the data clearly says otherwise.
- For questions about energy, stress or draining months, combine "By month" with what the user's notes say. Without notes, say that workload is recorded but feelings are not.
- Set thinEvidence=true and say so plainly whenever the data is insufficient to be certain.`,
  });
  const ids = validIds(raw.evidenceIds, ctx.shown);
  const unsupported = ids.length === 0 || inventedNumbers(raw.answer, ctx).length > 0;
  const confidence = unsupported ? "thin" : capConfidence(raw.confidence, ids.length);
  return {
    answer: cleanText(raw.answer, ctx.shown),
    evidenceIds: ids,
    confidence,
    thinEvidence: raw.thinEvidence || confidence === "thin",
  };
}
