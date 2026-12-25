import { apiImage, Id } from "@/lib/api";

/** A listing's photo for the dealer's pages: fetched with the key here, so the browser never holds it. */
export async function GET(_req: Request, { params }: { params: Promise<{ listing: string; photo: string }> }) {
  const p = await params;
  const listing = Id.safeParse(p.listing);
  const photo = Id.safeParse(p.photo);
  if (!listing.success || !photo.success) return new Response("Not found", { status: 404 });
  const img = await apiImage(`/v1/listings/${listing.data}/photos/${photo.data}`);
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(img.bytes, {
    headers: { "content-type": img.type, "cache-control": "private, max-age=3600", "content-security-policy": "default-src 'none'" },
  });
}
