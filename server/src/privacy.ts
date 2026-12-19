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
    .filter((a) => haystack.includes(a.id.toLowerCase()) || appears(a.title) || appears(a.body));
}
