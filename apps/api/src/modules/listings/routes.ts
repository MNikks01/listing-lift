import express, { Router, type RequestHandler, type Response } from "express";
import { z } from "zod";
import type { Metrics } from "../../lib/metrics.js";
import { IdParams, line, PageQuery } from "../../lib/params.js";
import { type Estimate, type NoEstimate, verdict } from "../comps/estimate.js";
import type { CompRepository } from "../comps/repository.js";
import type { Photo } from "./claude.js";
import { CATEGORIES, CONDITIONS } from "./machine.js";
import { type Listing, type ListingRepository, MAX_PHOTOS, STATUSES } from "./repository.js";
import { priceListing } from "./service.js";

const NewListing = z.object({ specText: z.string().trim().min(10).max(5000) }).strict();
const nullable = <T extends z.ZodType>(t: T) => t.nullable().optional();
const Edit = z
  .object({
    category: nullable(z.enum(CATEGORIES)),
    make: nullable(line(60)),
    model: nullable(line(60)),
    year: nullable(z.number().int().min(1950).max(2100)),
    hours: nullable(z.number().int().min(0).max(500_000)),
    condition: nullable(z.enum(CONDITIONS)),
    city: nullable(line(60)),
    features: z.array(line(120)).max(10).optional(),
    issues: z.array(line(120)).max(10).optional(),
    title: line(120).optional(),
    description: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();
const Publish = z.object({ pricePaise: z.number().int().min(100_00).max(1_000_00_00_000_00) }).strict();
const ListQuery = PageQuery.extend({ status: z.enum(STATUSES).optional() });
const PhotoParams = IdParams.extend({ photoId: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) });
const SlugParams = z.object({ slug: z.string().regex(/^[a-z0-9-]{8,80}$/) });
const PositionParams = SlugParams.extend({ position: z.coerce.number().int().min(1).max(MAX_PHOTOS) });

/** The image type from its first bytes, never from what the client says it is. */
export function sniff(b: Buffer): Photo["mime"] | undefined {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return undefined;
}

const sendPhoto = (res: Response, p: Photo, cache: string) =>
  void res.set({ "content-type": p.mime, "cache-control": cache, "content-security-policy": "default-src 'none'" }).send(p.bytes);

export function listingRoutes(deps: {
  repo: ListingRepository;
  comps: Pick<CompRepository, "forMachine">;
  metrics: Metrics;
  authenticate: RequestHandler;
  limit: RequestHandler;
  extractLimit: RequestHandler;
  idempotent: RequestHandler;
  maxPhotoBytes: number;
}): Router {
  const { repo, authenticate } = deps;
  const router = Router();
  const json = express.json({ limit: "64kb" });
  const image = express.raw({ type: ["image/*", "application/octet-stream"], limit: deps.maxPhotoBytes });
  const key = (res: Response) => res.locals.apiKeyId!;
  const withPrice = async (res: Response, l: Listing) => ({ listing: l, estimate: await priceListing(deps.comps, key(res), l) });
  const answer = (res: Response, r: Listing | "missing" | "busy" | "incomplete", busy: string) => {
    if (r === "missing") return void res.status(404).json({ error: "Listing not found" });
    if (r === "busy") return void res.status(409).json({ error: busy });
    if (r === "incomplete") return void res.status(409).json({ error: "Set the type, make and title before publishing" });
    return r;
  };

  router.post("/v1/listings", authenticate, deps.limit, json, deps.idempotent, async (req, res) => {
    const { specText } = NewListing.parse(req.body);
    res.status(201).json({ listing: await repo.create(key(res), specText) });
  });

  router.get("/v1/listings", authenticate, async (req, res) => void res.json(await repo.list(key(res), ListQuery.parse(req.query))));

  router.get("/v1/listings/:id", authenticate, async (req, res) => {
    const l = await repo.get(key(res), IdParams.parse(req.params).id);
    if (!l) return void res.status(404).json({ error: "Listing not found" });
    res.json(await withPrice(res, l));
  });

  router.put("/v1/listings/:id/photos", authenticate, deps.limit, image, async (req, res) => {
    const { id } = IdParams.parse(req.params);
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const mime = sniff(bytes);
    if (!mime) return void res.status(415).json({ error: "Send a JPEG, PNG or WebP photo as the body" });
    const r = await repo.addPhoto(key(res), id, { mime, bytes });
    if (r === "missing") return void res.status(404).json({ error: "Listing not found" });
    if (r === "busy")
      return void res.status(409).json({ error: "Photos cannot change while the listing is being read or once it is published" });
    if (r === "full") return void res.status(409).json({ error: `A listing has at most ${MAX_PHOTOS} photos` });
    res.status(r.added ? 201 : 200).json({ photo: { id: r.id, position: r.position } });
  });

  router.get("/v1/listings/:id/photos/:photoId", authenticate, async (req, res) => {
    const { id, photoId } = PhotoParams.parse(req.params);
    const p = await repo.photo(key(res), id, photoId);
    if (!p) return void res.status(404).json({ error: "Photo not found" });
    sendPhoto(res, p, "private, max-age=3600");
  });

  router.post("/v1/listings/:id/extract", authenticate, deps.extractLimit, async (req, res) => {
    const r = answer(
      res,
      await repo.startExtract(key(res), IdParams.parse(req.params).id),
      "The listing is already being read, or is published",
    );
    if (r) res.status(202).json({ listing: r });
  });

  router.put("/v1/listings/:id", authenticate, deps.limit, json, async (req, res) => {
    const edit = Edit.parse(req.body);
    const r = answer(
      res,
      await repo.update(key(res), IdParams.parse(req.params).id, edit),
      "Only a listing that has been read, and is not published, can be edited",
    );
    if (r) res.json(await withPrice(res, r));
  });

  router.post("/v1/listings/:id/publish", authenticate, deps.limit, json, deps.idempotent, async (req, res) => {
    const { pricePaise } = Publish.parse(req.body);
    const r = answer(
      res,
      await repo.publish(key(res), IdParams.parse(req.params).id, pricePaise),
      "Only a listing that has been read, and is not published, can be published",
    );
    if (!r) return;
    deps.metrics.published.inc();
    res.json(await withPrice(res, r));
  });

  // Public: what a buyer sees. The dealer's notes, and the estimate itself, stay private; only where the price sits shows.
  router.get("/v1/public/listings/:slug", async (req, res) => {
    const l = await repo.published(SlugParams.parse(req.params).slug);
    if (!l) return void res.status(404).json({ error: "Listing not found" });
    const e: Estimate | NoEstimate = await priceListing(deps.comps, l.owner, l);
    res.json({
      listing: {
        title: l.title,
        category: l.category,
        make: l.make,
        model: l.model,
        year: l.year,
        hours: l.hours,
        condition: l.condition,
        city: l.city,
        description: l.description,
        features: l.features,
        issues: l.issues,
        pricePaise: l.pricePaise,
        publishedAt: l.publishedAt,
        photos: l.photos.map((p) => p.position),
      },
      priceCheck: "reason" in e || l.pricePaise === null ? null : { verdict: verdict(l.pricePaise, e), comps: e.count },
    });
  });

  router.get("/v1/public/listings/:slug/photos/:position", async (req, res) => {
    const { slug, position } = PositionParams.parse(req.params);
    const p = await repo.publishedPhoto(slug, position);
    if (!p) return void res.status(404).json({ error: "Photo not found" });
    sendPhoto(res, p, "public, max-age=86400");
  });

  return router;
}
