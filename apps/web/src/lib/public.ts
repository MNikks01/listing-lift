import { z } from "zod";
import { PublicSchema } from "./api";

const Slug = z.string().regex(/^[a-z0-9-]{8,80}$/);
const Position = z.coerce.number().int().min(1).max(6);
const base = () =>
  z
    .string()
    .url()
    .default("http://localhost:3000")
    .parse(process.env.API_URL || undefined);

/** A published listing, as any buyer sees it. No key is sent: the API's public routes need none. Null if not published. */
export async function publicListing(slug: string) {
  if (!Slug.safeParse(slug).success) return null;
  const res = await fetch(new URL(`/v1/public/listings/${slug}`, base()), { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for a public listing`);
  return PublicSchema.parse(await res.json());
}

export async function publicImage(slug: string, position: string) {
  const n = Position.safeParse(position);
  if (!Slug.safeParse(slug).success || !n.success) return null;
  const res = await fetch(new URL(`/v1/public/listings/${slug}/photos/${n.data}`, base()), { signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for a public photo`);
  return { type: res.headers.get("content-type") ?? "application/octet-stream", bytes: await res.arrayBuffer() };
}
