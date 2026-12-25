import Link from "next/link";
import { apiGet, CompListSchema, configured } from "@/lib/api";
import { CATEGORY_TEXT, count, day, lakh } from "@/lib/format";
import { CompImportForm } from "../../forms";
import { Empty, NeedsKey, Table, Td } from "../../ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sales" };
const PAGE = 25;

export default async function Comps({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!configured()) return <NeedsKey />;
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const data = (await apiGet(`/v1/comps?limit=${PAGE}&offset=${(page - 1) * PAGE}`, CompListSchema))!;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Sales</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">What each listing is priced against: {count(data.total, "sale")}.</p>
      </div>
      <CompImportForm />
      {data.byCategory.length ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {data.byCategory.map((c) => `${CATEGORY_TEXT[c.category] ?? c.category}: ${c.n.toLocaleString("en-IN")}`).join(" · ")}
        </p>
      ) : null}
      <Table
        head={["Machine", "Hours", "Sold for", "City", "Sold on"]}
        empty={data.comps.length ? undefined : <Empty cols={5}>No sales yet. Import a sheet to price listings.</Empty>}
      >
        {data.comps.map((c) => (
          <tr key={c.id}>
            <Td>
              {c.year} {c.make} {c.model} <span className="text-zinc-500">{CATEGORY_TEXT[c.category]?.toLowerCase()}</span>
            </Td>
            <Td className="tabular-nums">{c.hours?.toLocaleString("en-IN") ?? "—"}</Td>
            <Td className="tabular-nums">{lakh(c.pricePaise)}</Td>
            <Td>{c.city ?? "—"}</Td>
            <Td>{c.soldOn ? day(c.soldOn) : "—"}</Td>
          </tr>
        ))}
      </Table>
      <p className="text-sm">
        {page > 1 ? (
          <Link href={`/comps?page=${page - 1}`} className="mr-4 underline">
            Newer
          </Link>
        ) : null}
        {page * PAGE < data.total ? (
          <Link href={`/comps?page=${page + 1}`} className="underline">
            Older
          </Link>
        ) : null}
      </p>
    </div>
  );
}
