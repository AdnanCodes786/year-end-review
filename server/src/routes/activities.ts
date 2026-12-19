import { Router } from "express";
import { linkId } from "../correlate/links.js";
import { HttpError } from "../http.js";
import { allActivities, forgetActivities, invalidateAnalysis } from "../session.js";
import { CreateLinkSchema, PatchActivitySchema, PatchLinkSchema, PrivacyBulkSchema } from "../types.js";
import { recorrelate, sessionMetrics, setGroupPrivacy, setItemPrivacy } from "../workspace.js";
import { wrap } from "./helpers.js";

/** Activities, privacy, links, and what code derives from them. */
export const activityRoutes = Router();

activityRoutes.get(
  "/activities",
  wrap((req, res) => {
    const source = typeof req.query.source === "string" ? req.query.source : "";
    const kind = typeof req.query.kind === "string" ? req.query.kind : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const list = allActivities(req.session!)
      .filter(
        (a) =>
          (!source || a.source === source) &&
          (!kind || a.kind === kind) &&
          (!q || a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q) || a.id.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.ts.localeCompare(b.ts));
    res.json(list);
  }),
);

activityRoutes.patch(
  "/activities/:id",
  wrap((req, res) => {
    const session = req.session!;
    const body = PatchActivitySchema.parse(req.body);
    const id = String(req.params.id);
    const target = allActivities(session).find((a) => a.id === id);
    if (!target) throw new HttpError(404, "Activity not found");
    setItemPrivacy(session, target, body.private);
    recorrelate(session);
    if (body.private) forgetActivities(session, [target]);
    else invalidateAnalysis(session);
    res.json(target);
  }),
);

activityRoutes.post(
  "/privacy/bulk",
  wrap((req, res) => {
    const session = req.session!;
    const body = PrivacyBulkSchema.parse(req.body);
    const changed = setGroupPrivacy(session, body);
    if (changed.length > 0) {
      recorrelate(session);
      if (body.private) forgetActivities(session, changed);
      else invalidateAnalysis(session);
    }
    res.json({ updated: changed.length });
  }),
);

activityRoutes.get(
  "/links",
  wrap((req, res) => {
    res.json(req.session!.links);
  }),
);

activityRoutes.patch(
  "/links/:id",
  wrap((req, res) => {
    const session = req.session!;
    const body = PatchLinkSchema.parse(req.body);
    const id = String(req.params.id);
    const existing = session.links.find((l) => l.id === id);
    if (!existing) throw new HttpError(404, "Link not found");
    if (body.status === "auto") session.decisions.delete(id);
    else session.decisions.set(id, body.status);
    recorrelate(session);
    invalidateAnalysis(session);
    res.json({ links: session.links, initiatives: session.initiatives });
  }),
);

activityRoutes.post(
  "/links",
  wrap((req, res) => {
    const session = req.session!;
    const { from, to } = CreateLinkSchema.parse(req.body);
    if (from === to) throw new HttpError(400, "Cannot link an activity to itself");
    const acts = allActivities(session);
    const a = acts.find((x) => x.id === from);
    const b = acts.find((x) => x.id === to);
    if (!a || !b) throw new HttpError(404, "One or both activities do not exist");
    if (a.private || b.private) throw new HttpError(400, "Cannot link a private activity");
    session.decisions.set(linkId(from, to), "manual");
    recorrelate(session);
    invalidateAnalysis(session);
    res.json({ links: session.links, initiatives: session.initiatives });
  }),
);

activityRoutes.get(
  "/initiatives",
  wrap((req, res) => {
    res.json(req.session!.initiatives);
  }),
);

activityRoutes.get(
  "/metrics",
  wrap((req, res) => {
    res.json(sessionMetrics(req.session!));
  }),
);
