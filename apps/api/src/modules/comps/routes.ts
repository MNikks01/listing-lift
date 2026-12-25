import express, { Router, type RequestHandler } from "express";
import { z } from "zod";
import { CsvError } from "../../lib/csv.js";
import type { Metrics } from "../../lib/metrics.js";
import { PageQuery } from "../../lib/params.js";
import { CATEGORIES } from "../listings/machine.js";
import { readComps } from "./read.js";
import type { CompRepository } from "./repository.js";

const CompQuery = PageQuery.extend({ category: z.enum(CATEGORIES).optional() });

export function compRoutes(deps: {
  repo: CompRepository;
  metrics: Metrics;
  authenticate: RequestHandler;
  limit: RequestHandler;
  idempotent: RequestHandler;
  maxImportBytes: number;
  maxImportRows: number;
}): Router {
  const { repo, authenticate } = deps;
  const router = Router();
  const csv = express.text({ type: ["text/csv", "text/plain"], limit: deps.maxImportBytes });

  // A sheet of past sales, posted as the CSV file itself. The same sale imported twice is kept once.
  router.post("/v1/comps", authenticate, deps.limit, csv, deps.idempotent, async (req, res) => {
    if (typeof req.body !== "string" || req.body.trim() === "")
      return void res.status(415).json({ error: "Send the CSV file as the body, with content-type text/csv" });
    let read;
    try {
      read = readComps(req.body, deps.maxImportRows);
    } catch (err) {
      if (!(err instanceof CsvError)) throw err;
      return void res.status(422).json({ error: err.message });
    }
    const { added, duplicates } = await repo.import(res.locals.apiKeyId!, read.comps);
    deps.metrics.compsImported.inc(added);
    res.status(201).json({ import: { added, duplicates, skipped: read.skipped, problems: read.problems } });
  });

  router.get(
    "/v1/comps",
    authenticate,
    async (req, res) => void res.json(await repo.list(res.locals.apiKeyId!, CompQuery.parse(req.query))),
  );

  return router;
}
