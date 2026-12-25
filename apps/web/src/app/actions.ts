"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  apiPost,
  apiPostText,
  apiPut,
  apiPutBytes,
  CATEGORIES,
  CompImportSchema,
  type CompImport,
  CONDITIONS,
  Id,
  ListingOneSchema,
} from "@/lib/api";
import { toPaise } from "@/lib/format";

export type FormState = { error: string | null; done?: string };

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};
const orNull = (s: string) => (s === "" ? null : s);
const int = (s: string) => (s === "" ? null : Number(s.replace(/,/g, "")));
const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** A new listing: the notes, then each photo, then reading starts. The photos pass through to the API and are not kept here. */
export async function createListing(_prev: FormState, form: FormData): Promise<FormState> {
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > MAX_PHOTOS) return { error: `At most ${MAX_PHOTOS} photos` };
  if (photos.some((p) => p.size > MAX_PHOTO_BYTES)) return { error: "Each photo must be 5 MB or less" };
  const made = await apiPost("/v1/listings", { specText: field(form, "specText") });
  if (!made.ok) return made;
  const { id } = ListingOneSchema.parse(made.data).listing;
  for (const p of photos) {
    const r = await apiPutBytes(`/v1/listings/${id}/photos`, new Uint8Array(await p.arrayBuffer()));
    if (!r.ok) return { error: `${p.name}: ${r.error}` };
  }
  const started = await apiPost(`/v1/listings/${id}/extract`, {});
  if (!started.ok) return started;
  redirect(`/listings/${id}`);
}

export async function readAgain(_prev: FormState, form: FormData): Promise<FormState> {
  const id = Id.parse(field(form, "id"));
  const r = await apiPost(`/v1/listings/${id}/extract`, {});
  if (!r.ok) return r;
  revalidatePath(`/listings/${id}`);
  return { error: null };
}

export async function saveListing(_prev: FormState, form: FormData): Promise<FormState> {
  const id = Id.parse(field(form, "id"));
  const category = field(form, "category");
  const condition = field(form, "condition");
  const r = await apiPut(`/v1/listings/${id}`, {
    title: field(form, "title"),
    description: field(form, "description"),
    category: CATEGORIES.find((c) => c === category) ?? null,
    condition: CONDITIONS.find((c) => c === condition) ?? null,
    make: orNull(field(form, "make")),
    model: orNull(field(form, "model")),
    year: int(field(form, "year")),
    hours: int(field(form, "hours")),
    city: orNull(field(form, "city")),
    features: lines(field(form, "features")),
    issues: lines(field(form, "issues")),
  });
  if (!r.ok) return r;
  revalidatePath(`/listings/${id}`);
  return { error: null, done: "Saved; the estimate is updated" };
}

export async function publishListing(_prev: FormState, form: FormData): Promise<FormState> {
  const id = Id.parse(field(form, "id"));
  const pricePaise = toPaise(field(form, "price"));
  if (!pricePaise) return { error: "Enter the asking price in rupees, such as 18,50,000 or 18.5 lakh" };
  const r = await apiPost(`/v1/listings/${id}/publish`, { pricePaise });
  if (!r.ok) return r;
  revalidatePath(`/listings/${id}`);
  revalidatePath("/");
  return { error: null };
}

/** A sales sheet, read by the browser and posted as text. */
export async function importComps(text: string): Promise<{ ok: true; result: CompImport } | { ok: false; error: string }> {
  const res = await apiPostText("/v1/comps", text, "text/csv");
  if (!res.ok) return res;
  revalidatePath("/comps");
  return { ok: true, result: CompImportSchema.parse(res.data).import };
}
