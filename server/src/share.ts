import type { runReport } from "./ai/prompts.js";
import { HttpError } from "./http.js";
import { findLeaks } from "./privacy.js";
import type { Activity, Metrics } from "./types.js";

const SECTION_TITLES: Record<string, string> = {
  contributions: "Engineering Contributions",
  initiatives: "Major Cross-Platform Initiatives",
  collaboration: "Collaboration & Reviews",
  execution: "Project Execution Patterns",
  growth: "Technical Growth",
  challenges: "Recurring Challenges",
  improvements: "Areas for Improvement",
  recommendations: "Recommendations for Next Year",
};

/** Formats a verified report into shareable Markdown and enforces a deterministic leak check against private items. */
export function buildShareMarkdown(
  report: Awaited<ReturnType<typeof runReport>>,
  allActivities: Activity[],
  metrics: Metrics,
): { markdown: string; excludedCount: number } {
  const excludedCount = allActivities.filter((a) => a.private).length;
  const lines: string[] = [
    "# YearTrace — Year in Review",
    "",
    `_Period: ${metrics.range.from} to ${metrics.range.to} · Private activities excluded: ${excludedCount}_`,
    "",
    "## Measured Overview",
    `- **Pull requests merged:** ${metrics.totals.prsMerged} (of ${metrics.totals.prsAuthored} authored across ${metrics.totals.reposContributed} repos)`,
    `- **Code reviews given:** ${metrics.totals.reviewsGiven}`,
    `- **Jira tickets completed:** ${metrics.totals.ticketsCompleted} (of ${metrics.totals.ticketsAssigned} assigned)`,
    `- **Scheduled meetings:** ${metrics.totals.meetings} (${metrics.totals.meetingHours}h total)`,
    `- **Entries from own notes and files:** ${metrics.totals.notes + metrics.totals.fileRecords}`,
    `- **Cross-platform initiatives:** ${metrics.totals.linkedInitiatives}`,
    "",
    "## Executive Summary _(AI interpretation)_",
    report.summary,
    "",
  ];

  for (const section of report.sections) {
    if (section.items.length === 0) continue;
    lines.push(`## ${SECTION_TITLES[section.key] ?? section.key}`);
    for (const item of section.items) {
      const refs = item.evidenceIds.join(", ");
      const caveat = item.caveat ? ` _(Note: ${item.caveat})_` : "";
      lines.push(`- **${item.title}** [${item.confidence} confidence]: ${item.text}${caveat} — _Evidence: ${refs}_`);
    }
    lines.push("");
  }

  if (report.insufficientEvidence.length > 0) {
    lines.push("## Evidence Limits");
    for (const note of report.insufficientEvidence) {
      lines.push(`- ${note}`);
    }
    lines.push("");
  }

  const markdown = lines.join("\n");
  const leaks = findLeaks(markdown, allActivities);
  if (leaks.length > 0) {
    throw new HttpError(
      409,
      `Share blocked: ${leaks.length} private activity reference(s) detected. Regenerate the report after updating privacy exclusions.`,
    );
  }
  return { markdown, excludedCount };
}
