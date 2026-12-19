import { createHash } from "node:crypto";
import { HttpError } from "../http.js";
import type { Activity, ImportInput } from "../types.js";
import { type DateRange, type FetchResult, extractRefs, inRange, trim } from "./common.js";
import { atNoon, dateStyle, readDate, toIsoDay } from "./dates.js";

/** Everything the user imported, whatever the period. `fetchFiles` picks the entries of the current one. */
export interface FileCreds {
  entries: Activity[];
}

const MAX_ENTRIES_PER_FILE = 1000;
const MAX_ENTRIES = 3000;
const MAX_NOTE_CHARS = 1500;
const MAX_TITLE_CHARS = 90;

interface Entry {
  kind: "note" | "record" | "meeting";
  ts: string;
  title: string;
  body: string;
  private?: boolean;
  meta?: Activity["meta"];
}

/** The ID depends only on the content, so importing the same file twice adds nothing. */
function toActivity(entry: Entry, file: string): Activity {
  const title = trim(entry.title, MAX_TITLE_CHARS) || "(untitled)";
  const body = trim(entry.body, MAX_NOTE_CHARS);
  const hash = createHash("sha256").update(JSON.stringify([entry.kind, entry.ts, title, body])).digest("hex");
  return {
    id: `FILE-${hash.slice(0, 10)}`,
    source: "files",
    kind: entry.kind,
    ts: entry.ts,
    title,
    body,
    url: "",
    refs: extractRefs(title, body),
    private: entry.private === true || /(?:^|\s)#private\b/i.test(`${entry.title} ${entry.body}`),
    meta: { file, ...entry.meta },
  };
}

/* ---- Notes: .txt, .md and pasted text ------------------------------- */

const withoutMarkup = (line: string): string => line.replace(/^[\s#>*_\-+[(]+/, "").replace(/[*_]{1,2}(?=\s|$)/g, "");

/** Splits long text at paragraphs, so that each part is short enough for the model to read in full. */
function splitLong(text: string): string[] {
  const parts: string[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    for (let rest = paragraph.trim(); rest; rest = rest.slice(MAX_NOTE_CHARS)) {
      const piece = rest.slice(0, MAX_NOTE_CHARS);
      const last = parts.at(-1);
      if (last !== undefined && last.length + piece.length + 2 <= MAX_NOTE_CHARS) parts[parts.length - 1] = `${last}\n\n${piece}`;
      else parts.push(piece);
    }
  }
  return parts;
}

/** A line that starts with a date begins a new entry. Text before the first date gets the date the user chose. */
function parseNotes(text: string, fallbackDay: string, warnings: string[]): Entry[] {
  const lines = text.split("\n");
  const style = dateStyle(lines.map(withoutMarkup), fallbackDay, warnings);
  const sections: { day: string; heading: string; lines: string[] }[] = [{ day: fallbackDay, heading: "", lines: [] }];
  for (const line of lines) {
    const date = readDate(withoutMarkup(line), style);
    if (date) sections.push({ day: date.day, heading: date.rest.replace(/^[\s:|)\]*_.,–—-]+/, ""), lines: [] });
    else sections.at(-1)!.lines.push(line);
  }
  // A lone heading above dated entries is the title of the file, not a note
  if (sections.length > 1 && /^#[^\n]*$/.test(sections[0]!.lines.join("\n").trim())) sections.shift();
  return sections.flatMap(({ day, heading, lines: content }) => {
    const body = content.join("\n").trim();
    if (!body && !heading) return [];
    const title = heading || withoutMarkup(body.split("\n")[0]!);
    return (body ? splitLong(body) : [""]).map(
      (part, i): Entry => ({
        kind: "note",
        ts: atNoon(day),
        title: i === 0 ? title : `${trim(title, MAX_TITLE_CHARS - 12)} (part ${i + 1})`,
        body: part === title ? "" : part,
      }),
    );
  });
}

/* ---- Tables: .csv and .tsv ------------------------------------------ */

/** Reads CSV with quoted fields, which may contain the delimiter, line breaks and doubled quotes. */
export function readCsv(text: string): string[][] {
  const firstLine = text.split("\n", 1)[0]!;
  const delimiter = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"' && field.trim() === "") {
      quoted = true;
    } else if (c === delimiter || c === "\n") {
      row.push(field.trim());
      field = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else {
      field += c;
    }
  }
  rows.push([...row, field.trim()]);
  return rows.filter((r) => r.some((value) => value !== ""));
}

const DATE_HEADER = /date|day|time|when|month|start/i;
const TITLE_HEADER = /^(?:title|name|summary|subject|description|activity|task|event|item|merchant|payee|notes?|entry|project|category)$/i;

/** The column whose values are mostly dates, preferring one that is named like a date. */
function findDateColumn(header: string[], rows: string[][], year: string): number {
  const isDate = (value: string) => [true, false].some((dayFirst) => readDate(value, { dayFirst, year }) !== null);
  const candidates = header.flatMap((_, i) => (rows.filter((r) => isDate(r[i] ?? "")).length >= rows.length / 2 ? [i] : []));
  return candidates.find((i) => DATE_HEADER.test(header[i]!)) ?? candidates[0] ?? -1;
}

/** Each row with a date becomes one record that keeps all its columns. */
function parseTable(text: string, fallbackDay: string, warnings: string[]): Entry[] {
  const [header, ...rows] = readCsv(text);
  if (!header || rows.length === 0) throw new HttpError(400, "This table has no rows below its header.");
  const dateColumn = findDateColumn(header, rows, fallbackDay.slice(0, 4));
  if (dateColumn < 0) throw new HttpError(400, "No date column was found. Add a column named Date, for example with 2026-03-14.");

  const style = dateStyle(rows.map((r) => r[dateColumn] ?? ""), fallbackDay, warnings);
  const others = header.map((name, i) => ({ name: name || `Column ${i + 1}`, i })).filter(({ i }) => i !== dateColumn);
  const titleColumn = (others.find(({ name }) => TITLE_HEADER.test(name)) ?? others[0])?.i ?? dateColumn;
  const entries = rows.flatMap((row): Entry[] => {
    const date = readDate(row[dateColumn] ?? "", style);
    if (!date) return [];
    const body = others.flatMap(({ name, i }) => (row[i] ? [`${name}: ${row[i]}`] : [])).join("; ");
    return [{ kind: "record", ts: atNoon(date.day), title: row[titleColumn] || body, body }];
  });
  if (entries.length < rows.length) warnings.push(`${rows.length - entries.length} rows without a readable date were skipped.`);
  return entries;
}

/* ---- Calendar exports: .ics ----------------------------------------- */

const ICS_TIME = /^(\d{4})(\d{2})(\d{2})(?:T([01]\d|2[0-3])([0-5]\d)([0-5]\d))?/;

/** The value of a calendar property such as "SUMMARY;LANGUAGE=en:Design review". */
function property(lines: string[], name: string): string {
  const line = lines.find((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`)) ?? "";
  return line
    .slice(line.indexOf(":") + 1)
    .replace(/\\n/gi, "\n")
    .replace(/\\([,;\\])/g, "$1")
    .trim();
}

function eventTime(lines: string[], name: string): { ts: string; allDay: boolean } | null {
  const m = property(lines, name).match(ICS_TIME);
  const day = m && toIsoDay(m[1]!, Number(m[2]), Number(m[3]));
  if (!day) return null;
  return m[4] ? { ts: `${day}T${m[4]}:${m[5]}:${m[6]}.000Z`, allDay: false } : { ts: atNoon(day), allDay: true };
}

function parseCalendar(text: string, warnings: string[]): Entry[] {
  const blocks = text.replace(/\n[ \t]/g, "").split("BEGIN:VEVENT").slice(1); // long lines continue after a space
  let repeating = 0;
  const entries = blocks.flatMap((block): Entry[] => {
    const lines = block.split("END:VEVENT")[0]!.split("\n");
    const start = eventTime(lines, "DTSTART");
    if (!start || property(lines, "STATUS") === "CANCELLED") return [];
    if (property(lines, "RRULE")) repeating++;
    const end = eventTime(lines, "DTEND");
    const durationMinutes = end && !start.allDay ? Math.round((Date.parse(end.ts) - Date.parse(start.ts)) / 60_000) : 0;
    const attendees = lines.filter((l) => l.startsWith("ATTENDEE")).length;
    return [
      {
        kind: attendees > 1 ? "meeting" : "record",
        ts: start.ts,
        title: property(lines, "SUMMARY") || "(untitled event)",
        body: property(lines, "DESCRIPTION").replace(/<[^>]+>/g, " "),
        private: /^(?:PRIVATE|CONFIDENTIAL)$/.test(property(lines, "CLASS")),
        meta: { ...(durationMinutes > 0 ? { durationMinutes } : {}), ...(attendees > 0 ? { attendees } : {}) },
      },
    ];
  });
  if (repeating > 0) warnings.push(`${repeating} repeating events were counted once, on their first date.`);
  return entries;
}

/* ---- Import --------------------------------------------------------- */

const NOTE_TYPES = ["", "txt", "md", "markdown", "log"];

function parseEntries(type: string, text: string, date: string, warnings: string[]): Entry[] {
  if (type === "ics") return parseCalendar(text, warnings);
  if (type === "csv" || type === "tsv") return parseTable(text, date, warnings);
  if (NOTE_TYPES.includes(type)) return parseNotes(text, date, warnings);
  throw new HttpError(400, `.${type} files can't be read. Use .txt, .md, .csv, .tsv or .ics.`);
}

/** Turns one file, or pasted text, into activities. */
export function parseFile({ name, text: raw, date }: ImportInput): FetchResult {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (text.includes("\0")) throw new HttpError(400, "This is not a text file. Use .txt, .md, .csv, .tsv or .ics.");
  const type = name.match(/\.(\w+)$/)?.[1]?.toLowerCase() ?? "";

  const warnings: string[] = [];
  const entries = parseEntries(type, text, date, warnings);
  if (entries.length === 0) throw new HttpError(400, "No entries were found in this file.");
  if (entries.length > MAX_ENTRIES_PER_FILE) {
    warnings.push(`${name} has ${entries.length} entries; only the first ${MAX_ENTRIES_PER_FILE} were loaded.`);
  }
  return { activities: entries.slice(0, MAX_ENTRIES_PER_FILE).map((e) => toActivity(e, name)), warnings };
}

/** Adds new entries to earlier ones. Entries that are already there are skipped. */
export function mergeEntries(earlier: Activity[], added: Activity[]): Activity[] {
  const merged = [...new Map([...earlier, ...added].map((a) => [a.id, a])).values()];
  if (merged.length > MAX_ENTRIES) {
    throw new HttpError(400, `At most ${MAX_ENTRIES} imported entries can be kept. Disconnect your files to start again.`);
  }
  return merged;
}

export const filesLabel = (entries: Activity[]): string => [...new Set(entries.map((a) => String(a.meta.file)))].join(", ");

export function fetchFiles({ entries }: FileCreds, range: DateRange): FetchResult {
  return { activities: entries.filter((a) => inRange(a.ts, range)), warnings: [] };
}
