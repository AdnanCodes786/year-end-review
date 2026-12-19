import type { Activity, Finding } from "../types.js";
import type { AiContext } from "./context.js";

const ID = String.raw`(?:GH-(?:PR|C|REV|ISS)-[\w./#@-]*\w|JIRA-[A-Z][A-Z0-9]+-\d+|CAL-\w[\w@.-]*\w|INIT-\d+)`;
const BRACKETED_IDS = new RegExp(String.raw`\s*[[(]\s*(?:(?:evidence|see|e\.g\.)?:?\s*)?${ID}(?:\s*(?:,|;|and|&)+\s*${ID})*\s*[\])]`, "gi");
const BARE_ID = new RegExp(ID, "g");

/**
 * Makes AI text readable: internal IDs and Markdown marks are removed, because the UI shows
 * the evidence next to each claim.
 */
export function cleanText(text: string, activities: Activity[]): string {
  const titles = new Map(activities.map((a) => [a.id, a.title]));
  return text
    .replace(BRACKETED_IDS, "")
    .replace(BARE_ID, (id) => {
      if (id.startsWith("JIRA-")) return id.slice(5);
      const title = titles.get(id);
      return title ? `"${title}"` : "a related item";
    })
    .replace(/\*\*|__|`/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([.,;:])/g, "$1")
    .trim();
}

const numbersIn = (text: string): string[] =>
  (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/^0+(?=\d)/, ""));

/** Numbers above 10 that appear nowhere in the data the model was given, so it must have made them up. */
export function inventedNumbers(text: string, ctx: AiContext): string[] {
  const known = new Set(numbersIn(ctx.text));
  return numbersIn(text).filter((n) => Number(n) > 10 && !known.has(n));
}

/** Cleans a finding's text. A finding with an invented number is dropped (null). */
export function cleanFinding<T extends Pick<Finding, "title" | "text" | "caveat">>(f: T, ctx: AiContext): T | null {
  if (inventedNumbers(`${f.title} ${f.text}`, ctx).length > 0) return null;
  return {
    ...f,
    title: cleanText(f.title, ctx.shown),
    text: cleanText(f.text, ctx.shown),
    caveat: cleanText(f.caveat, ctx.shown),
  };
}
