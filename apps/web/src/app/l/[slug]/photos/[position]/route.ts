import { publicImage } from "@/lib/public";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; position: string }> }) {
  const { slug, position } = await params;
  const img = await publicImage(slug, position);
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(img.bytes, {
    headers: { "content-type": img.type, "cache-control": "public, max-age=86400", "content-security-policy": "default-src 'none'" },
  });
}
