import { HttpError, fetchJson } from "../http.js";
import type { Activity } from "../types.js";
import { type DateRange, type FetchResult, extractRefs, trim } from "./common.js";

const API = "https://www.googleapis.com/calendar/v3";
const MAX_PAGES = 4;

export interface CalendarCreds {
  accessToken: string; // short-lived Google OAuth token (calendar.readonly); never logged or returned
  email: string;
}

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  visibility?: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType: string }[] };
  recurringEventId?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  organizer?: { self?: boolean };
  attendees?: { self?: boolean; responseStatus?: string }[];
}

const auth = (token: string): HeadersInit => ({ Authorization: `Bearer ${token}`, Accept: "application/json" });

export async function connectCalendar(accessToken: string): Promise<CalendarCreds & { label: string }> {
  const cal = await fetchJson<{ id: string }>(`${API}/calendars/primary`, { headers: auth(accessToken) }).catch((e: unknown) => {
    if (e instanceof HttpError && (e.status === 400 || e.status === 401 || e.status === 429)) {
      throw new HttpError(400, "Google rejected the calendar token. Reconnect and grant read-only calendar access.");
    }
    throw e;
  });
  return { accessToken, email: cal.id, label: `${cal.id} (Google Calendar)` };
}

const hasMeet = (e: GoogleEvent): boolean =>
  !!e.hangoutLink || !!e.conferenceData?.entryPoints?.some((p) => p.entryPointType === "video");

/** Timed, non-cancelled meetings with at least one other attendee or a video link. Metadata only. */
export function toMeeting(e: GoogleEvent): Activity | null {
  const start = e.start?.dateTime;
  const end = e.end?.dateTime;
  if (!start || !end || e.status === "cancelled") return null;
  const attendees = e.attendees ?? [];
  const self = attendees.find((a) => a.self);
  if (self?.responseStatus === "declined") return null;
  if (attendees.length <= 1 && !hasMeet(e)) return null; // solo focus block, not a meeting
  const title = e.summary?.trim() || "(untitled meeting)";
  const description = (e.description ?? "").replace(/<[^>]+>/g, " ");
  const durationMinutes = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60_000));
  return {
    id: `CAL-${e.id}`,
    source: "calendar",
    kind: "meeting",
    ts: start,
    title,
    body: trim(description, 400),
    url: e.htmlLink ?? "",
    refs: extractRefs(title, description),
    private: e.visibility === "private" || e.visibility === "confidential",
    meta: {
      durationMinutes,
      attendees: attendees.length,
      isRecurring: !!e.recurringEventId,
      hasMeet: hasMeet(e),
      isOneOnOne: attendees.length === 2,
      organizerIsMe: !!e.organizer?.self,
    },
  };
}

export async function fetchCalendar(creds: CalendarCreds, range: DateRange): Promise<FetchResult> {
  const warnings: string[] = [];
  const events: GoogleEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      timeMin: `${range.from}T00:00:00Z`,
      timeMax: `${range.to}T23:59:59Z`,
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const data = await fetchJson<{ items?: GoogleEvent[]; nextPageToken?: string }>(
      `${API}/calendars/primary/events?${params}`,
      { headers: auth(creds.accessToken) },
    ).catch((e: unknown) => {
      if (e instanceof HttpError && (e.status === 400 || e.status === 401)) {
        throw new HttpError(400, "Google Calendar access expired. Reconnect Google Calendar and sync again.");
      }
      throw e;
    });
    events.push(...(data.items ?? []));
    pageToken = data.nextPageToken;
    if (!pageToken) break;
    if (page === MAX_PAGES - 1) warnings.push("Calendar: more than 1000 events; only the first 1000 were loaded.");
  }
  const activities = events.map(toMeeting).filter((a): a is Activity => a !== null);
  warnings.push("Calendar: only meeting metadata (title, time, attendee count) is used, never meeting content.");
  return { activities, warnings };
}
