import Link from "next/link";
import { apiGet, configured, ListingListSchema } from "@/lib/api";
import { CATEGORY_TEXT, count, hours, lakh, STATUS_TEXT, STATUS_TONE, when } from "@/lib/format";
import { button } from "@/lib/styles";
import { AutoRefresh } from "../forms";
import { Badge, Empty, NeedsKey, Table, Td } from "../ui";

export const dynamic = "force-dynamic";
const PAGE = 25;

export default async function Listings({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!configured()) return <NeedsKey />;
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const data = (await apiGet(`/v1/listings?limit=${PAGE}&offset=${(page - 1) * PAGE}`, ListingListSchema))!;
  const reading = data.listings.some((l) => l.status === "extracting");
  return (
    <div className="space-y-6">
      {reading ? <AutoRefresh seconds={2} /> : null}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Listings</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Your notes and photos, read into a listing and priced against your sales.
          </p>
        </div>
        <Link href="/new" className={button}>
          New listing
        </Link>
      </div>
      <Table
        head={["Machine", "Status", "Asking", "Added"]}
        empty={data.listings.length ? undefined : <Empty cols={4}>No listings yet. Add one with your notes and photos.</Empty>}
      >
        {data.listings.map((l) => (
          <tr key={l.id}>
            <Td>
              <Link href={`/listings/${l.id}`} className="font-medium underline-offset-2 hover:underline">
                {l.title ?? "Reading…"}
              </Link>
              <p className="text-xs text-zinc-500">
                {[
                  l.category ? CATEGORY_TEXT[l.category] : null,
                  l.status === "draft" || l.status === "extracting" ? null : hours(l.hours),
                  l.city,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </Td>
            <Td>
              <Badge tone={STATUS_TONE[l.status]}>{STATUS_TEXT[l.status]}</Badge>
            </Td>
            <Td className="tabular-nums">{l.pricePaise ? lakh(l.pricePaise) : "—"}</Td>
            <Td className="text-zinc-600 dark:text-zinc-400">{when(l.createdAt)}</Td>
          </tr>
        ))}
      </Table>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {count(data.total, "listing")}
        {page > 1 ? (
          <Link href={`/?page=${page - 1}`} className="ml-4 underline">
            Newer
          </Link>
        ) : null}
        {page * PAGE < data.total ? (
          <Link href={`/?page=${page + 1}`} className="ml-4 underline">
            Older
          </Link>
        ) : null}
      </p>
    </div>
  );
}
