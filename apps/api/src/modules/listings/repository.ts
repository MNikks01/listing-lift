import { createHash, randomBytes } from "node:crypto";
import type pg from "pg";
import { transaction } from "../../lib/tx.js";
import type { Photo } from "./claude.js";
import type { Extraction } from "./machine.js";

export const STATUSES = ["draft", "extracting", "ready", "failed", "published"] as const;
export type Status = (typeof STATUSES)[number];
/** Photos per listing; Claude reads all of them in one call. */
export const MAX_PHOTOS = 6;

export interface Listing {
  id: number;
  status: Status;
  specText: string;
  category: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  hours: number | null;
  condition: string | null;
  city: string | null;
  title: string | null;
  description: string | null;
  features: string[];
  issues: string[];
  extractedBy: "claude" | "rules" | null;
  extractNote: string | null;
  error: string | null;
  pricePaise: number | null;
  slug: string | null;
  publishedAt: string | null;
  createdAt: string;
  photos: { id: number; position: number }[];
}

interface ListingRow {
  id: string;
  status: Status;
  spec_text: string;
  category: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  hours: number | null;
  condition: string | null;
  city: string | null;
  title: string | null;
  description: string | null;
  features: string[];
  issues: string[];
  extracted_by: "claude" | "rules" | null;
  extract_note: string | null;
  error: string | null;
  price_paise: string | null;
  slug: string | null;
  published_at: Date | null;
  created_at: Date;
  photos: { id: number; position: number }[];
}
const toListing = (r: ListingRow): Listing => ({
  id: Number(r.id),
  status: r.status,
  specText: r.spec_text,
  category: r.category,
  make: r.make,
  model: r.model,
  year: r.year,
  hours: r.hours,
  condition: r.condition,
  city: r.city,
  title: r.title,
  description: r.description,
  features: r.features,
  issues: r.issues,
  extractedBy: r.extracted_by,
  extractNote: r.extract_note,
  error: r.error,
  pricePaise: r.price_paise === null ? null : Number(r.price_paise),
  slug: r.slug,
  publishedAt: r.published_at?.toISOString() ?? null,
  createdAt: r.created_at.toISOString(),
  photos: r.photos,
});
const PHOTOS = `COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'position', p.position) ORDER BY p.position)
  FROM photos p WHERE p.listing_id = l.id), '[]') AS photos`;
const SELECT = `SELECT l.*, ${PHOTOS} FROM listings l`;

export type Edit = Partial<Omit<Extraction, "title" | "description">> & { title?: string; description?: string };
const EDITABLE: Record<keyof Edit, string> = {
  category: "category",
  make: "make",
  model: "model",
  year: "year",
  hours: "hours",
  condition: "condition",
  city: "city",
  features: "features",
  issues: "issues",
  title: "title",
  description: "description",
};

export interface Claimed {
  id: number;
  owner: number;
  specText: string;
  attempts: number;
}

const SLUG_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
/** A readable, unguessable public address: the title in words, then 10 random characters (about 52 bits). */
export const slugFor = (title: string, random = randomBytes(10)) =>
  `${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)}-${[...random].map((b) => SLUG_CHARS[b % SLUG_CHARS.length]).join("")}`;

export class ListingRepository {
  constructor(private readonly pool: pg.Pool) {}

  async create(owner: number, specText: string): Promise<Listing> {
    const { rows } = await this.pool.query<{ id: string }>("INSERT INTO listings (api_key_id, spec_text) VALUES ($1, $2) RETURNING id", [
      owner,
      specText,
    ]);
    return (await this.get(owner, Number(rows[0]!.id)))!;
  }

  async get(owner: number, id: number): Promise<Listing | undefined> {
    const { rows } = await this.pool.query<ListingRow>(`${SELECT} WHERE l.id = $1 AND l.api_key_id = $2`, [id, owner]);
    return rows[0] && toListing(rows[0]);
  }

  async list(owner: number, o: { status?: Status; limit: number; offset: number }) {
    const params: unknown[] = [owner];
    let where = "l.api_key_id = $1";
    if (o.status) where += ` AND l.status = $${params.push(o.status)}`;
    const [page, total] = await Promise.all([
      // The page is picked first, so photos are gathered for its rows only, not for every row the offset skips.
      this.pool.query<ListingRow>(
        `SELECT l.*, ${PHOTOS} FROM (SELECT * FROM listings l WHERE ${where} ORDER BY l.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}) l ORDER BY l.id DESC`,
        [...params, o.limit, o.offset],
      ),
      this.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM listings l WHERE ${where}`, params),
    ]);
    return { listings: page.rows.map(toListing), total: total.rows[0]!.n };
  }

  /**
   * Adds a photo to a listing that is not being read or published. The listing row is locked, so two uploads at once
   * cannot both take the last place. The same photo twice is kept once.
   */
  async addPhoto(
    owner: number,
    id: number,
    photo: Photo,
  ): Promise<{ id: number; position: number; added: boolean } | "missing" | "busy" | "full"> {
    return transaction(this.pool, async (c) => {
      const { rows } = await c.query<{ status: Status }>("SELECT status FROM listings WHERE id = $1 AND api_key_id = $2 FOR UPDATE", [
        id,
        owner,
      ]);
      if (!rows[0]) return "missing";
      if (rows[0].status === "extracting" || rows[0].status === "published") return "busy";
      const sha = createHash("sha256").update(photo.bytes).digest("hex");
      const same = await c.query<{ id: string; position: number }>(
        "SELECT id, position FROM photos WHERE listing_id = $1 AND sha256 = $2",
        [id, sha],
      );
      if (same.rows[0]) return { id: Number(same.rows[0].id), position: same.rows[0].position, added: false };
      const { rows: n } = await c.query<{ n: number }>("SELECT count(*)::int AS n FROM photos WHERE listing_id = $1", [id]);
      if (n[0]!.n >= MAX_PHOTOS) return "full";
      const { rows: made } = await c.query<{ id: string; position: number }>(
        `INSERT INTO photos (listing_id, mime, bytes, size, sha256, position)
         VALUES ($1, $2, $3, $4, $5, (SELECT COALESCE(max(position), 0) + 1 FROM photos WHERE listing_id = $1)) RETURNING id, position`,
        [id, photo.mime, photo.bytes, photo.bytes.length, sha],
      );
      return { id: Number(made[0]!.id), position: made[0]!.position, added: true };
    });
  }

  async photo(owner: number, listingId: number, photoId: number): Promise<Photo | undefined> {
    const { rows } = await this.pool.query<{ mime: Photo["mime"]; bytes: Buffer }>(
      "SELECT p.mime, p.bytes FROM photos p JOIN listings l ON l.id = p.listing_id WHERE p.id = $1 AND l.id = $2 AND l.api_key_id = $3",
      [photoId, listingId, owner],
    );
    return rows[0];
  }

  async photos(id: number): Promise<Photo[]> {
    const { rows } = await this.pool.query<{ mime: Photo["mime"]; bytes: Buffer }>(
      "SELECT mime, bytes FROM photos WHERE listing_id = $1 ORDER BY position",
      [id],
    );
    return rows;
  }

  /** Queues a listing to be read. 'busy' while it is being read or once it is published. */
  async startExtract(owner: number, id: number): Promise<Listing | "missing" | "busy"> {
    const { rowCount } = await this.pool.query(
      `UPDATE listings SET status = 'extracting', attempts = 0, run_after = now(), locked_until = NULL, error = NULL, updated_at = now()
       WHERE id = $1 AND api_key_id = $2 AND status IN ('draft', 'ready', 'failed')`,
      [id, owner],
    );
    const listing = await this.get(owner, id);
    return !listing ? "missing" : rowCount ? listing : "busy";
  }

  /** Claims listings to read. A claim is a lease: one held by a worker that died is claimed again once it runs out. */
  async claim(n: number, leaseMs: number): Promise<Claimed[]> {
    const { rows } = await this.pool.query<{ id: string; api_key_id: string; spec_text: string; attempts: number }>(
      `UPDATE listings SET locked_until = now() + make_interval(secs => $2::double precision / 1000), attempts = attempts + 1
       WHERE id IN (SELECT id FROM listings WHERE status = 'extracting' AND run_after <= now() AND (locked_until IS NULL OR locked_until < now())
                    ORDER BY run_after FOR UPDATE SKIP LOCKED LIMIT $1)
       RETURNING id, api_key_id, spec_text, attempts`,
      [n, leaseMs],
    );
    return rows.map((r) => ({ id: Number(r.id), owner: Number(r.api_key_id), specText: r.spec_text, attempts: r.attempts }));
  }

  async saveExtraction(id: number, e: Extraction, by: "claude" | "rules", note: string | null): Promise<void> {
    await this.pool.query(
      `UPDATE listings SET status = 'ready', category = $2, make = $3, model = $4, year = $5, hours = $6, condition = $7, city = $8,
         features = $9, issues = $10, title = $11, description = $12, extracted_by = $13, extract_note = $14, error = NULL,
         locked_until = NULL, updated_at = now()
       WHERE id = $1 AND status = 'extracting'`,
      [
        id,
        e.category,
        e.make,
        e.model,
        e.year,
        e.hours,
        e.condition,
        e.city,
        JSON.stringify(e.features),
        JSON.stringify(e.issues),
        e.title,
        e.description,
        by,
        note,
      ],
    );
  }

  async retry(id: number, error: string, delayMs: number): Promise<void> {
    await this.pool.query(
      `UPDATE listings SET error = $2, locked_until = NULL, run_after = now() + make_interval(secs => $3::double precision / 1000)
       WHERE id = $1 AND status = 'extracting'`,
      [id, error.slice(0, 500), delayMs],
    );
  }

  /** A dealer's corrections. Only a listing that has been read and is not yet published can be edited. */
  async update(owner: number, id: number, edit: Edit): Promise<Listing | "missing" | "busy"> {
    const sets: string[] = [];
    const params: unknown[] = [id, owner];
    for (const [k, v] of Object.entries(edit) as [keyof Edit, unknown][]) {
      if (v === undefined) continue;
      sets.push(`${EDITABLE[k]} = $${params.push(Array.isArray(v) ? JSON.stringify(v) : v)}`);
    }
    const { rowCount } = await this.pool.query(
      `UPDATE listings SET ${[...sets, "updated_at = now()"].join(", ")} WHERE id = $1 AND api_key_id = $2 AND status IN ('ready', 'failed')`,
      params,
    );
    const listing = await this.get(owner, id);
    return !listing ? "missing" : rowCount ? listing : "busy";
  }

  /** Publishes a read listing at its own public address. */
  async publish(owner: number, id: number, pricePaise: number): Promise<Listing | "missing" | "busy" | "incomplete"> {
    const current = await this.get(owner, id);
    if (!current) return "missing";
    if (current.status !== "ready") return "busy";
    if (!current.title || !current.category || !current.make) return "incomplete";
    const { rowCount } = await this.pool.query(
      `UPDATE listings SET status = 'published', price_paise = $3, slug = $4, published_at = now(), updated_at = now()
       WHERE id = $1 AND api_key_id = $2 AND status = 'ready'`,
      [id, owner, pricePaise, slugFor(current.title)],
    );
    return rowCount ? (await this.get(owner, id))! : "busy";
  }

  async published(slug: string): Promise<(Listing & { owner: number }) | undefined> {
    const { rows } = await this.pool.query<ListingRow & { api_key_id: string }>(`${SELECT} WHERE l.slug = $1 AND l.status = 'published'`, [
      slug,
    ]);
    return rows[0] && { ...toListing(rows[0]), owner: Number(rows[0].api_key_id) };
  }

  async publishedPhoto(slug: string, position: number): Promise<Photo | undefined> {
    const { rows } = await this.pool.query<{ mime: Photo["mime"]; bytes: Buffer }>(
      "SELECT p.mime, p.bytes FROM photos p JOIN listings l ON l.id = p.listing_id WHERE l.slug = $1 AND l.status = 'published' AND p.position = $2",
      [slug, position],
    );
    return rows[0];
  }

  async backlog(): Promise<number> {
    const { rows } = await this.pool.query<{ n: number }>("SELECT count(*)::int AS n FROM listings WHERE status = 'extracting'");
    return rows[0]!.n;
  }
}
