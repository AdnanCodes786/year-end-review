import type { Activity, Confidence, Finding, Insights, Report } from "./types.js";

export function validIds(ids: string[], activities: Activity[]): string[] {
  const known = new Set(activities.map((a) => a.id));
  return [...new Set(ids.filter((id) => known.has(id)))];
}

/** Confidence can never exceed what the amount of evidence supports. */
export function capConfidence(confidence: Confidence, evidenceCount: number): Confidence {
  if (evidenceCount < 2) return "thin";
  if (evidenceCount < 3 && confidence === "high") return "medium";
  return confidence;
}

/** Keeps a finding only if it cites real activities; downgrades over-confident claims. */
export function verifyFinding(f: Finding, activities: Activity[]): Finding | null {
  const ids = validIds(f.evidenceIds, activities);
  if (ids.length === 0) return null;
  const confidence = capConfidence(f.confidence, ids.length);
  const caveat = confidence === "thin" && !f.caveat ? "Based on very little evidence; treat as a hypothesis." : f.caveat;
  return { ...f, evidenceIds: ids, confidence, caveat };
}

export function verifyFindings(list: Finding[], activities: Activity[]): { kept: Finding[]; dropped: number } {
  const kept = list.map((f) => verifyFinding(f, activities)).filter((f): f is Finding => f !== null);
  return { kept, dropped: list.length - kept.length };
}

export function verifyInsights(raw: Insights, activities: Activity[]) {
  let dropped = 0;
  const dimensions = raw.dimensions.map((d) => {
    const { kept, dropped: n } = verifyFindings(d.findings, activities);
    dropped += n;
    return { key: d.key, findings: kept, insufficientEvidence: d.insufficientEvidence };
  });
  return { dimensions, droppedFindings: dropped };
}

export function verifyReport(raw: Report, activities: Activity[]) {
  let dropped = 0;
  const sections = raw.sections.map((s) => {
    const { kept, dropped: n } = verifyFindings(s.items, activities);
    dropped += n;
    return { key: s.key, items: kept };
  });
  return {
    summary: raw.summary,
    sections,
    insufficientEvidence: raw.insufficientEvidence,
    droppedItems: dropped,
  };
}
