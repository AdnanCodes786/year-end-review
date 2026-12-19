import { randomUUID } from "node:crypto";
import { Router } from "express";
import { runChat, runInsights, runReport, runYearPlan } from "../ai/prompts.js";
import { isGeminiConfigured } from "../config.js";
import { HttpError } from "../http.js";
import { aiLimiter } from "../rateLimits.js";
import { addChatTurn, allActivities, invalidateAnalysis, type ResultKind, type Session } from "../session.js";
import { buildShareMarkdown } from "../share.js";
import { ChatRequestSchema, CorrectionSchema, type ChatTurn } from "../types.js";
import { sessionMetrics } from "../workspace.js";
import { wrap } from "./helpers.js";

export const aiRoutes = Router();

const GENERATORS = { insights: runInsights, report: runReport, plan: runYearPlan } satisfies Record<ResultKind, unknown>;

async function generate(session: Session, kind: ResultKind): Promise<unknown> {
  // Data may change while the model is writing. If activities are made private meanwhile, `session.results`
  // is replaced, so this result lands in the discarded object and is never saved.
  const { dataVersion, results } = session;
  const data = await GENERATORS[kind](
    allActivities(session),
    session.initiatives,
    sessionMetrics(session),
    session.corrections,
  );
  results[kind] = { data, dataVersion };
  return data;
}

const isFresh = (session: Session, kind: ResultKind): boolean =>
  session.results[kind]?.dataVersion === session.dataVersion;

for (const kind of Object.keys(GENERATORS) as ResultKind[]) {
  // The saved result, if any. Never calls the model.
  aiRoutes.get(
    `/${kind}`,
    wrap((req, res) => {
      const session = req.session!;
      const saved = session.results[kind];
      res.json({ data: saved?.data ?? null, stale: saved !== undefined && !isFresh(session, kind) });
    }),
  );

  aiRoutes.post(
    `/${kind}`,
    aiLimiter,
    wrap(async (req, res) => {
      const session = req.session!;
      const reuse = req.query.refresh !== "1" && isFresh(session, kind);
      res.json(reuse ? session.results[kind]!.data : await generate(session, kind));
    }),
  );
}

aiRoutes.get(
  "/chat",
  wrap((req, res) => {
    res.json(req.session!.chat);
  }),
);

aiRoutes.post(
  "/chat",
  aiLimiter,
  wrap(async (req, res) => {
    const session = req.session!;
    const { question } = ChatRequestSchema.parse(req.body);
    const { results } = session;
    const answer = await runChat(
      question,
      session.chat,
      allActivities(session),
      session.initiatives,
      sessionMetrics(session),
      session.corrections,
    );
    const turn: ChatTurn = { question, answer, askedAt: new Date().toISOString() };
    // Replaced results mean activities were made private meanwhile, and this answer may mention them.
    if (session.results === results) addChatTurn(session, turn);
    res.json(turn);
  }),
);

aiRoutes.delete(
  "/chat",
  wrap((req, res) => {
    req.session!.chat = [];
    res.json([]);
  }),
);

const MAX_CORRECTIONS = 50;

aiRoutes.get(
  "/corrections",
  wrap((req, res) => {
    res.json(req.session!.corrections);
  }),
);

aiRoutes.post(
  "/corrections",
  wrap((req, res) => {
    const session = req.session!;
    const input = CorrectionSchema.parse(req.body);
    if (session.corrections.length >= MAX_CORRECTIONS) {
      throw new HttpError(400, `You can keep ${MAX_CORRECTIONS} corrections. Remove one first.`);
    }
    session.corrections.push({ id: randomUUID(), ...input });
    invalidateAnalysis(session);
    res.json(session.corrections);
  }),
);

aiRoutes.delete(
  "/corrections/:id",
  wrap((req, res) => {
    const session = req.session!;
    session.corrections = session.corrections.filter((c) => c.id !== req.params.id);
    invalidateAnalysis(session);
    res.json(session.corrections);
  }),
);

aiRoutes.post(
  "/share",
  aiLimiter,
  wrap(async (req, res) => {
    const session = req.session!;
    const acts = allActivities(session);
    const metrics = sessionMetrics(session);
    type ReportData = Awaited<ReturnType<typeof runReport>>;
    let report: ReportData;
    const { results } = session;
    if (isFresh(session, "report")) {
      report = session.results.report!.data as ReportData;
    } else if (isGeminiConfigured()) {
      report = (await generate(session, "report")) as ReportData;
      if (session.results !== results) {
        throw new HttpError(409, "Items were made private while the review was being written. Create the copy again.");
      }
    } else {
      // Allows testing shareable measured summary + leak check even before GEMINI_API_KEY is added
      report = {
        summary: "AI narrative unavailable (GEMINI_API_KEY not configured); showing measured overview only.",
        sections: [],
        insufficientEvidence: ["AI interpretation skipped because GEMINI_API_KEY is not configured."],
        droppedItems: 0,
      };
    }
    res.json(buildShareMarkdown(report, acts, metrics));
  }),
);
