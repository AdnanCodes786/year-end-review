/** Reads the dates people write in notes and spreadsheets. */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?";
const ISO = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?!\d)/;
const DAY_MONTH = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+${MONTH}(?:,?[\\s-]+(\\d{4})\\b)?`, "i");
const MONTH_DAY = new RegExp(`^${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4})\\b)?`, "i");
const MONTH_YEAR = new RegExp(`^${MONTH}\\s+(\\d{4})\\b`, "i");
const NUMERIC = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/;
const WEEKDAY = /^(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\b[,.]?\s*/i;

export interface DateStyle {
  /** Whether 03/04/2026 means 3 April. */
  dayFirst: boolean;
  /** Used for dates written without a year. */
  year: string;
}

/** "YYYY-MM-DD", or null when there is no such day. */
export function toIsoDay(year: string, month: number, day: number): string | null {
  const iso = `${year.length === 2 ? `20${year}` : year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** Midday, so that the day stays the same in almost every time zone. */
export const atNoon = (day: string): string => `${day}T12:00:00.000Z`;

const monthNumber = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** Reads a date at the start of `text`. Returns the day and the text after it. */
export function readDate(text: string, style: DateStyle): { day: string; rest: string } | null {
  const input = text.replace(WEEKDAY, "");
  const found = (m: RegExpMatchArray, day: string | null, hasYear = true) => {
    const rest = input.slice(m[0].length);
    // Without a year, "March 3 people joined" is a sentence, so the date must stand apart
    if (!day || (!hasYear && !/^\s*(?:$|[:|)\]*–—-])/.test(rest))) return null;
    return { day, rest };
  };
  let m = input.match(ISO);
  if (m) return found(m, toIsoDay(m[1]!, Number(m[2]), Number(m[3] ?? 1)));
  m = input.match(DAY_MONTH);
  if (m) return found(m, toIsoDay(m[3] ?? style.year, monthNumber(m[2]!), Number(m[1])), m[3] !== undefined);
  m = input.match(MONTH_DAY);
  if (m) return found(m, toIsoDay(m[3] ?? style.year, monthNumber(m[1]!), Number(m[2])), m[3] !== undefined);
  m = input.match(MONTH_YEAR);
  if (m) return found(m, toIsoDay(m[2]!, monthNumber(m[1]!), 1));
  m = input.match(NUMERIC);
  if (!m) return null;
  const [day, month] = style.dayFirst ? [m[1], m[2]] : [m[2], m[1]];
  return found(m, toIsoDay(m[3]!, Number(month), Number(day)));
}

/** Decides between day/month and month/day from the whole file, because a single date can fit both. */
export function dateStyle(texts: string[], fallbackDay: string, warnings: string[]): DateStyle {
  const numeric = texts.map((t) => t.replace(WEEKDAY, "").match(NUMERIC)).filter((m) => m !== null);
  const monthFirst = numeric.some((m) => Number(m[2]) > 12);
  if (numeric.length > 0 && !monthFirst && !numeric.some((m) => Number(m[1]) > 12)) {
    warnings.push("Dates such as 03/04/2026 were read as day/month/year. Write 2026-04-03 if that is wrong.");
  }
  return { dayFirst: !monthFirst, year: fallbackDay.slice(0, 4) };
}
