import { createHash } from "node:crypto";
import { ConnectionModel } from "./models/connection.model.js";
import { SessionModel } from "./models/session.model.js";
import type { Session, SourceState } from "./session.js";
import { SOURCES, type Source } from "./types.js";
import { seal, unseal } from "./vault.js";

/** Raise this when the shape of AI results changes, so results saved in the old shape are not reused. */
const AI_RESULT_VERSION = 4;

/** The parts of a session stored encrypted in `sessions.state`. */
interface SavedState extends Pick<Session, "links" | "initiatives" | "dataVersion" | "results" | "chat"> {
  corrections?: Session["corrections"]; // missing in workspaces saved by older versions
  aiVersion?: number;
  decisions: [string, "confirmed" | "rejected" | "manual"][];
  privacy?: { items: [string, boolean][]; groups: string[] }; // missing in workspaces saved by older versions
}

/** The parts of a source stored encrypted in `connections.secret`. */
type SavedSecret = Pick<SourceState, "creds" | "activities">;

/** Digest of each connection as last saved, so that unchanged activities are not encrypted and sent again. */
const savedConnections = new WeakMap<Session, Map<Source, string>>();

const digest = (state: SourceState | undefined): string =>
  createHash("sha256").update(JSON.stringify(state ?? null)).digest("base64");

/** Writes the session and the connections that changed, each linked to the user. */
export async function saveSession(s: Session): Promise<void> {
  const state: SavedState = {
    links: s.links,
    initiatives: s.initiatives,
    dataVersion: s.dataVersion,
    results: s.results,
    chat: s.chat,
    corrections: s.corrections,
    aiVersion: AI_RESULT_VERSION,
    decisions: [...s.decisions],
    privacy: { items: [...s.privacy.items], groups: [...s.privacy.groups] },
  };
  await SessionModel.updateOne(
    { _id: s.id, userId: s.uid },
    { $set: { range: s.range ?? null, state: seal(s.uid, state), lastActiveAt: new Date(s.touchedAt) } },
    { upsert: true },
  );

  const saved = savedConnections.get(s);
  const digests = new Map(SOURCES.map((source) => [source, digest(s.sources[source])]));
  const changed = SOURCES.filter((source) => saved?.get(source) !== digests.get(source));
  if (changed.length === 0) return;

  await ConnectionModel.bulkWrite(
    changed.map((source) => {
      const filter = { sessionId: s.id, source };
      const src = s.sources[source];
      if (!src) return { deleteOne: { filter } }; // disconnected: its token must not stay in the database
      const secret: SavedSecret = { creds: src.creds, activities: src.activities };
      const $set = {
        userId: s.uid,
        label: src.label,
        isSample: src.isSample,
        activityCount: src.activities.length,
        lastError: src.error ?? null,
        secret: seal(s.uid, secret),
      };
      return { updateOne: { filter, update: { $set }, upsert: true } };
    }),
  );
  savedConnections.set(s, digests);
}

/** Loads the user's session with its connections. Throws if the data can't be decrypted. */
export async function loadSession(uid: string): Promise<Session | null> {
  const doc = await SessionModel.findOne({ userId: uid });
  if (!doc) return null;
  const connections = await ConnectionModel.find({ sessionId: doc._id, userId: uid });
  const state = unseal<SavedState>(uid, doc.state);

  const sources: Session["sources"] = {};
  for (const c of connections) {
    sources[c.source] = {
      label: c.label,
      isSample: c.isSample,
      ...(c.lastError ? { error: c.lastError } : {}),
      ...unseal<SavedSecret>(uid, c.secret),
    };
  }
  // Older versions kept privacy only on the activities
  const markedPrivate = Object.values(sources).flatMap((src) => src.activities.filter((a) => a.private));
  return {
    id: doc._id,
    uid,
    touchedAt: Date.now(),
    sources,
    ...(doc.range ? { range: { from: doc.range.from, to: doc.range.to } } : {}),
    links: state.links,
    initiatives: state.initiatives,
    dataVersion: state.dataVersion ?? 0,
    results: state.aiVersion === AI_RESULT_VERSION ? state.results : {},
    chat: state.chat ?? [],
    corrections: state.corrections ?? [],
    decisions: new Map(state.decisions),
    privacy: {
      items: new Map(state.privacy?.items ?? markedPrivate.map((a) => [a.id, true])),
      groups: new Set(state.privacy?.groups),
    },
  };
}
