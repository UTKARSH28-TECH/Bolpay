// Business analytics, reports and the assistant. They show cost and money owed, so: owner only.
// Mounted behind authenticate + requireShop; req.auth.shopId is the only shop ever read.
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { answerQuestion, SUGGESTIONS } from "../services/assistant.js";
import { getBusinessDate } from "../services/businessDay.js";
import { businessSummary } from "../services/insights.js";
import { resolvePeriod } from "../services/period.js";
import { buildReport, REPORT_TYPES, reportNeedsPeriod } from "../services/reports.js";

const ownerOnly = (req, res, next) =>
  req.auth.role === "owner" ? next() : res.status(403).json({ success: false, error: "Only the shop owner can see business reports." });
const single = (query) => Object.values(query).every((v) => typeof v === "string" && v.length <= 60);

export function createBusinessRouters({ models, timeZone }) {
  const zoneOf = (req) => req.auth.timeZone ?? timeZone;
  const period = (req) => resolvePeriod(req.query, getBusinessDate(new Date(), zoneOf(req)));

  const insights = Router();
  insights.use(ownerOnly);
  insights.get("/", async (req, res) => {
    if (!single(req.query)) return res.status(400).json({ success: false, error: "Invalid request." });
    const chosen = period(req);
    if (chosen.error) return res.status(400).json({ success: false, error: chosen.error });
    const summary = await businessSummary(models, req.auth.shopId, zoneOf(req), chosen);
    res.json({ success: true, ...summary });
  });

  const reports = Router();
  reports.use(ownerOnly);
  reports.get("/:type", async (req, res) => {
    const { type } = req.params;
    if (!REPORT_TYPES.includes(type)) return res.status(404).json({ success: false, error: "Unknown report." });
    if (!single(req.query)) return res.status(400).json({ success: false, error: "Invalid request." });
    const chosen = reportNeedsPeriod(type) ? period(req) : {};
    if (chosen.error) return res.status(400).json({ success: false, error: chosen.error });
    const report = await buildReport(type, { models, shopId: req.auth.shopId, zone: zoneOf(req), from: chosen.from, to: chosen.to }, req.query.q ?? "");
    res.json({ success: true, type, from: chosen.from ?? null, to: chosen.to ?? null, ...report });
  });

  const assistant = Router();
  assistant.use(ownerOnly);
  assistant.get("/", (_req, res) => res.json({ success: true, mode: "rules", suggestions: SUGGESTIONS }));
  assistant.post(
    "/",
    rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, error: "Too many questions at once. Wait a minute." } }),
    async (req, res) => {
      const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
      if (!question || question.length > 200) return res.status(400).json({ success: false, error: "Ask a question of up to 200 characters." });
      res.json({ success: true, mode: "rules", ...(await answerQuestion(models, req.auth.shopId, zoneOf(req), question)) });
    }
  );

  return { insights, reports, assistant };
}
