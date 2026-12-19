import type { Activity } from "./types.js";

export const analyzable = (activities: Activity[]): Activity[] => activities.filter((a) => !a.private);

const MIN_FRAGMENT = 20;
const normalize = (s: string): string => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Deterministic post-check for shareable output: returns private activities whose ID, title or a
 * long fragment of their text appears in `output`. An empty list means the output is safe to share.
 */
export function findLeaks(output: string, activities: Activity[]): Activity[] {
  const haystack = normalize(output);
  /** Finds the whole ID, so that a private #1 is not found inside #12. */
  const containsId = (id: string): boolean => {
    const text = id.toLowerCase();
    for (let at = haystack.indexOf(text); at !== -1; at = haystack.indexOf(text, at + 1)) {
      if (!/[a-z0-9]/.test(haystack[at + text.length] ?? "")) return true;
    }
    return false;
  };
  const appears = (text: string): boolean => {
    const t = normalize(text);
    if (t.length === 0) return false;
    if (t.length < MIN_FRAGMENT) return t.length >= 8 && haystack.includes(t);
    for (let i = 0; i + MIN_FRAGMENT <= t.length; i += 10) {
      if (haystack.includes(t.slice(i, i + MIN_FRAGMENT))) return true;
    }
    return false;
  };
  return activities
    .filter((a) => a.private)
    .filter((a) => containsId(a.id) || appears(a.title) || appears(a.body));
}
