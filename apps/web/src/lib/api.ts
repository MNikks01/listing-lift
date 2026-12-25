import { z } from "zod";

const Env = z.object({
  API_URL: z.string().url().default("http://localhost:3000"),
  /** The team's API key. Read only on the server: pages and server actions call the API, the browser never does. */
  WEB_API_KEY: z.string().min(1).optional(),
});
const env = () => Env.parse({ API_URL: process.env.API_URL || undefined, WEB_API_KEY: process.env.WEB_API_KEY || undefined });

export const Id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const CATEGORIES = [
  "backhoe_loader",
  "excavator",
  "wheel_loader",
  "skid_steer",
  "tractor",
  "crane",
  "compactor",
  "motor_grader",
  "concrete_mixer",
  "forklift",
  "other",
] as const;
export const CONDITIONS = ["excellent", "good", "fair", "needs_work"] as const;
export const STATUSES = ["draft", "extracting", "ready", "failed", "published"] as const;
export type Status = (typeof STATUSES)[number];

const ListingSchema = z.object({
  id: z.number(),
  status: z.enum(STATUSES),
  specText: z.string(),
  category: z.enum(CATEGORIES).nullable(),
  make: z.string().nullable(),
  model: z.string().nullable(),
  year: z.number().nullable(),
  hours: z.number().nullable(),
  condition: z.enum(CONDITIONS).nullable(),
  city: z.string().nullable(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  features: z.array(z.string()),
  issues: z.array(z.string()),
  extractedBy: z.enum(["claude", "rules"]).nullable(),
  extractNote: z.string().nullable(),
  error: z.string().nullable(),
  pricePaise: z.number().nullable(),
  slug: z.string().nullable(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  photos: z.array(z.object({ id: z.number(), position: z.number() })),
});
export type Listing = z.infer<typeof ListingSchema>;
const CompSchema = z.object({
  id: z.number(),
  category: z.string(),
  make: z.string(),
  model: z.string(),
  year: z.number(),
  hours: z.number().nullable(),
  pricePaise: z.number(),
  city: z.string().nullable(),
  soldOn: z.string().nullable(),
});
export type Comp = z.infer<typeof CompSchema>;
const EstimateSchema = z.union([
  z.object({
    lowPaise: z.number(),
    midPaise: z.number(),
    highPaise: z.number(),
    basis: z.enum(["model", "make", "category"]),
    count: z.number(),
    comps: z.array(CompSchema.extend({ adjustedPaise: z.number() })),
  }),
  z.object({ reason: z.string() }),
]);
export type Estimate = z.infer<typeof EstimateSchema>;
export const ListingListSchema = z.object({ listings: z.array(ListingSchema), total: z.number() });
export const ListingOneSchema = z.object({ listing: ListingSchema });
export const PricedSchema = z.object({ listing: ListingSchema, estimate: EstimateSchema });
export const CompListSchema = z.object({
  comps: z.array(CompSchema),
  total: z.number(),
  byCategory: z.array(z.object({ category: z.string(), n: z.number() })),
});
export const CompImportSchema = z.object({
  import: z.object({
    added: z.number(),
    duplicates: z.number(),
    skipped: z.number(),
    problems: z.array(z.object({ row: z.number(), reason: z.string() })),
  }),
});
export type CompImport = z.infer<typeof CompImportSchema>["import"];
export const PublicSchema = z.object({
  listing: z.object({
    title: z.string().nullable(),
    category: z.enum(CATEGORIES).nullable(),
    make: z.string().nullable(),
    model: z.string().nullable(),
    year: z.number().nullable(),
    hours: z.number().nullable(),
    condition: z.enum(CONDITIONS).nullable(),
    city: z.string().nullable(),
    description: z.string().nullable(),
    features: z.array(z.string()),
    issues: z.array(z.string()),
    pricePaise: z.number().nullable(),
    publishedAt: z.string().nullable(),
    photos: z.array(z.number()),
  }),
  priceCheck: z.object({ verdict: z.enum(["below", "within", "above"]), comps: z.number() }).nullable(),
});

const ErrorBody = z.object({
  error: z.string(),
  issues: z.object({ formErrors: z.array(z.string()), fieldErrors: z.record(z.string(), z.array(z.string())) }).optional(),
});

export class NotConfigured extends Error {}
export const configured = () => Boolean(env().WEB_API_KEY);

async function call(path: string, init: RequestInit, fetchImpl: typeof fetch): Promise<Response> {
  // Long enough for a large comps import or a 5 MB photo.
  const { API_URL, WEB_API_KEY } = env();
  if (!WEB_API_KEY) throw new NotConfigured("WEB_API_KEY is not set");
  return fetchImpl(new URL(path, API_URL), {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Bearer ${WEB_API_KEY}`, "content-type": "application/json", ...init.headers },
  });
}

/** Server-side GET validated against the contract above, so API drift fails here, not as a broken page. Null on 404. */
export async function apiGet<T>(
  path: string,
  schema: z.ZodType<T>,
  fetchImpl: typeof fetch = fetch,
  headers: Record<string, string> = {},
): Promise<T | null> {
  const res = await call(path, { headers }, fetchImpl);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
  return schema.parse(await res.json());
}

const RawBody = z.object({ raw: z.union([z.string(), z.instanceof(Uint8Array)]), type: z.string() }).strict();
type Written = { ok: true; data: unknown } | { ok: false; error: string };
export const apiPost = (path: string, body: unknown, fetchImpl: typeof fetch = fetch) => send("POST", path, body, fetchImpl);
export const apiPut = (path: string, body: unknown, fetchImpl: typeof fetch = fetch) => send("PUT", path, body, fetchImpl);
export const apiDelete = (path: string, fetchImpl: typeof fetch = fetch) => send("DELETE", path, undefined, fetchImpl);
/** Puts a file's bytes as they are, such as a photo; the API works out its type. */
export const apiPutBytes = (path: string, bytes: Uint8Array, fetchImpl: typeof fetch = fetch) =>
  send("PUT", path, { raw: bytes, type: "application/octet-stream" }, fetchImpl);
/** Fetches a photo's bytes for the page to show. Null on 404. */
export async function apiImage(path: string, fetchImpl: typeof fetch = fetch): Promise<{ type: string; bytes: ArrayBuffer } | null> {
  const res = await call(path, {}, fetchImpl);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
  return { type: res.headers.get("content-type") ?? "application/octet-stream", bytes: await res.arrayBuffer() };
}
/** Posts a file's text as it is, such as a CSV export. */
export const apiPostText = (path: string, text: string, type: string, fetchImpl: typeof fetch = fetch) =>
  send("POST", path, { raw: text, type }, fetchImpl);

/** A write for server actions. A 4xx comes back as its message so the form can show it; 5xx throws. */
async function send(method: "POST" | "PUT" | "DELETE", path: string, body: unknown, fetchImpl: typeof fetch): Promise<Written> {
  const raw = RawBody.safeParse(body);
  const init: RequestInit = raw.success
    ? { method, body: raw.data.raw, headers: { "content-type": raw.data.type } }
    : { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
  const res = await call(path, init, fetchImpl);
  if (res.ok) return { ok: true, data: res.status === 204 ? null : await res.json() };
  if (res.status >= 500) throw new Error(`API ${res.status} for ${path}`);
  const parsed = ErrorBody.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return { ok: false, error: `Request failed (${res.status})` };
  // A validation 400 names the fields at fault, e.g. "thresholdHours: Too small".
  const { error, issues } = parsed.data;
  const details = [...(issues?.formErrors ?? []), ...Object.entries(issues?.fieldErrors ?? {}).map(([f, ms]) => `${f}: ${ms.join(", ")}`)];
  return { ok: false, error: details.length ? details.join("; ") : error };
}
