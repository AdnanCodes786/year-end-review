import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import { log } from "./logger.js";
import { dbEnabled } from "./db.js";
import { HttpError } from "./http.js";
import { findLeaks } from "./privacy.js";
import { loadSession, saveSession } from "./sessionStore.js";
import type { Activity, ChatTurn, Correction, Initiative, Link, Source } from "./types.js";
import type { GithubCreds } from "./connectors/github.js";
import type { JiraCreds } from "./connectors/jira.js";
import type { CalendarCreds } from "./connectors/calendar.js";
import type { FileCreds } from "./connectors/files.js";

export interface SourceState {
  label: string;
  isSample: boolean;
  creds?: GithubCreds | JiraCreds | CalendarCreds | FileCreds;
  activities: Activity[];
  error?: string;
}

export type ResultKind = "insights" | "report" | "plan";

export interface SavedResult {
  data: unknown;
  dataVersion: number;
}

export interface Session {
  id: string;
  uid: string; // Firebase uid, or "dev" when auth is disabled
  touchedAt: number;
  sources: Partial<Record<Source, SourceState>>;
  range?: { from: string; to: string };
  links: Link[];
  decisions: Map<string, "confirmed" | "rejected" | "manual">; // survive re-syncs; keyed by link id
  initiatives: Initiative[];
  /** The user's privacy choices. They outlive the activities, which come and go with the period and connection. */
  privacy: {
    items: Map<string, boolean>; // by activity id
    groups: Set<string>; // private "source:<source>" and "repo:<owner/name>", also for items loaded later
  };
  /** Increments when analysed data changes, so saved AI results can be recognised as out of date. */
  dataVersion: number;
  results: Partial<Record<ResultKind, SavedResult>>;
  chat: ChatTurn[];
  corrections: Correction[];
}

/** Everyone who clicks "Demo Engineer" shares this account, so its workspaces are never saved or reused. */
export const DEMO_UID = "usr_demo_alex";

const sessions = new Map<string, Session>();

const saveQueue = new Map<string, Promise<void>>();

/** Saves the workspace so it survives logout, expiry and server restarts. One save at a time per user. */
export function persistSession(s: Session): Promise<void> {
  if (s.uid === DEMO_UID || !dbEnabled()) return Promise.resolve();
  const save = (saveQueue.get(s.uid) ?? Promise.resolve())
    .then(() => saveSession(s))
    .catch((err: unknown) => {
      log.error("db", `Could not save session: ${err instanceof Error ? err.message : String(err)}`);
    });
  saveQueue.set(s.uid, save);
  return save.finally(() => {
    if (saveQueue.get(s.uid) === save) saveQueue.delete(s.uid);
  });
}

async function restoreSession(uid: string): Promise<Session | null> {
  if (uid === DEMO_UID || !dbEnabled()) return null;
  const saved = await loadSession(uid).catch((err: unknown) => {
    log.error("db", `Could not load session: ${err instanceof Error ? err.message : String(err)}`);
    throw new HttpError(503, "Your saved workspace could not be opened. Please try again in a moment.");
  });
  if (!saved) return null;
  // Another request may have restored it while this one was waiting
  const active = sessions.get(saved.id);
  if (active) return active;
  evict(Date.now());
  sessions.set(saved.id, saved);
  return saved;
}

function evict(now: number): void {
  for (const [id, s] of sessions) {
    if (now - s.touchedAt > config.sessionTtlMs) sessions.delete(id);
  }
  while (sessions.size >= config.maxSessions) {
    const oldest = [...sessions.values()].sort((a, b) => a.touchedAt - b.touchedAt)[0];
    if (!oldest) break;
    sessions.delete(oldest.id);
  }
}

function activeSession(uid: string): Session | null {
  const active = uid === DEMO_UID ? undefined : [...sessions.values()].find((s) => s.uid === uid);
  if (!active || Date.now() - active.touchedAt > config.sessionTtlMs) return null;
  active.touchedAt = Date.now();
  return active;
}

/** The user's existing workspace if they have one, otherwise a new empty one. */
export async function openSession(uid: string): Promise<Session> {
  return activeSession(uid) ?? (await restoreSession(uid)) ?? activeSession(uid) ?? createSession(uid);
}

function createSession(uid: string): Session {
  const now = Date.now();
  evict(now);
  const session: Session = {
    id: randomUUID(),
    uid,
    touchedAt: now,
    sources: {},
    links: [],
    decisions: new Map(),
    initiatives: [],
    privacy: { items: new Map(), groups: new Set() },
    dataVersion: 0,
    results: {},
    chat: [],
    corrections: [],
  };
  sessions.set(session.id, session);
  return session;
}

/** Returns the session only when it exists, is not expired and belongs to `uid`. */
export async function getSession(id: string, uid: string): Promise<Session | null> {
  let s = sessions.get(id);
  if (s && s.uid !== uid) return null;
  if (s && Date.now() - s.touchedAt > config.sessionTtlMs) {
    sessions.delete(id);
    s = undefined;
  }
  if (!s) {
    const restored = await restoreSession(uid);
    if (restored?.id !== id) return null;
    s = restored;
  }
  s.touchedAt = Date.now();
  return s;
}

export const allActivities = (s: Session): Activity[] =>
  Object.values(s.sources).flatMap((state) => state?.activities ?? []);

/** Marks saved AI results as out of date. They stay readable until they are generated again. */
export function invalidateAnalysis(s: Session): void {
  s.dataVersion++;
}

/**
 * Removes everything the AI wrote from activities that were made private or disconnected: all saved
 * results, and chat turns and corrections that cite or quote them.
 */
export function forgetActivities(s: Session, removed: Activity[]): void {
  invalidateAnalysis(s);
  s.results = {};
  const ids = new Set(removed.map((a) => a.id));
  const hidden = removed.map((a) => ({ ...a, private: true }));
  const isClean = (evidenceIds: string[], text: string): boolean =>
    !evidenceIds.some((id) => ids.has(id)) && findLeaks(text, hidden).length === 0;
  s.chat = s.chat.filter(({ question, answer }) => isClean(answer.evidenceIds, `${question}\n${answer.answer}`));
  s.corrections = s.corrections.filter((c) => isClean(c.evidenceIds, `${c.claim}\n${c.note}`));
}

const MAX_SAVED_TURNS = 100;

export function addChatTurn(s: Session, turn: ChatTurn): void {
  s.chat = [...s.chat, turn].slice(-MAX_SAVED_TURNS);
}

