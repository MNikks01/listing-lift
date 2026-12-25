import type pg from "pg";
import { type Comp, type Machine, MIN_COMPS } from "./estimate.js";
import type { CompIn } from "./read.js";

interface CompRow {
  id: string;
  category: string;
  make: string;
  model: string;
  year: number;
  hours: number | null;
  price_paise: string;
  city: string | null;
  sold_on: string | null;
}
const toComp = (r: CompRow): Comp => ({
  id: Number(r.id),
  category: r.category,
  make: r.make,
  model: r.model,
  year: r.year,
  hours: r.hours,
  pricePaise: Number(r.price_paise),
  city: r.city,
  soldOn: r.sold_on,
});
const COLUMNS = "id, category, make, model, year, hours, price_paise, city, to_char(sold_on, 'YYYY-MM-DD') AS sold_on";

/** Most comps one estimate reads: the newest matching sales. */
const MAX_FOR_ESTIMATE = 2000;

export class CompRepository {
  constructor(private readonly pool: pg.Pool) {}

  /** Adds the sales not already imported, in one statement. */
  async import(owner: number, comps: CompIn[]): Promise<{ added: number; duplicates: number }> {
    if (!comps.length) return { added: 0, duplicates: 0 };
    const col = <K extends keyof CompIn>(k: K) => comps.map((c) => c[k]);
    const { rowCount } = await this.pool.query(
      `INSERT INTO comps (api_key_id, ref, category, make, model, year, hours, price_paise, city, sold_on)
       SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::int[], $7::int[], $8::bigint[], $9::text[], $10::date[])
       ON CONFLICT (api_key_id, ref) DO NOTHING`,
      [
        owner,
        col("ref"),
        col("category"),
        col("make"),
        col("model"),
        col("year"),
        col("hours"),
        col("pricePaise"),
        col("city"),
        col("soldOn"),
      ],
    );
    const added = rowCount ?? 0;
    return { added, duplicates: comps.length - added };
  }

  /**
   * Comps for a machine, narrowest first: the same model, else the same make, else the same type. Each level is one
   * indexed query, and most machines are priced from the first.
   */
  async forMachine(owner: number, m: Machine): Promise<Comp[]> {
    const levels: [string, unknown[]][] = [
      ["AND lower(make) = lower($3) AND lower(model) = lower($4)", [m.make, m.model]],
      ["AND lower(make) = lower($3)", [m.make]],
      ["", []],
    ];
    for (const [where, extra] of levels) {
      const { rows } = await this.pool.query<CompRow>(
        `SELECT ${COLUMNS} FROM comps WHERE api_key_id = $1 AND category = $2 ${where}
         ORDER BY sold_on DESC NULLS LAST, id DESC LIMIT ${MAX_FOR_ESTIMATE}`,
        [owner, m.category, ...extra],
      );
      if (rows.length >= MIN_COMPS) return rows.map(toComp);
    }
    return [];
  }

  async list(owner: number, o: { category?: string; limit: number; offset: number }) {
    const params: unknown[] = [owner];
    let where = "api_key_id = $1";
    if (o.category) where += ` AND category = $${params.push(o.category)}`;
    const [page, total, counts] = await Promise.all([
      this.pool.query<CompRow>(
        `SELECT ${COLUMNS} FROM comps WHERE ${where} ORDER BY id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, o.limit, o.offset],
      ),
      this.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM comps WHERE ${where}`, params),
      this.pool.query<{ category: string; n: number }>(
        "SELECT category, count(*)::int AS n FROM comps WHERE api_key_id = $1 GROUP BY category ORDER BY n DESC",
        [owner],
      ),
    ]);
    return { comps: page.rows.map(toComp), total: total.rows[0]!.n, byCategory: counts.rows };
  }
}
