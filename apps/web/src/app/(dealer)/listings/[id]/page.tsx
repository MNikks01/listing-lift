import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGet, configured, Id, PricedSchema } from "@/lib/api";
import { basis, CATEGORY_TEXT, CONDITION_TEXT, day, hours, lakh, rupees, STATUS_TEXT, STATUS_TONE, VERDICT_TEXT, when } from "@/lib/format";
import { box } from "@/lib/styles";
import { AutoRefresh, EditForm, PublishForm, ReadAgain } from "../../../forms";
import { Badge, NeedsKey, Table, Td } from "../../../ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Listing" };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  if (!configured()) return <NeedsKey />;
  const id = Id.safeParse((await params).id);
  if (!id.success) notFound();
  const data = await apiGet(`/v1/listings/${id.data}`, PricedSchema);
  if (!data) notFound();
  const { listing: l, estimate: e } = data;
  const priced = "reason" in e ? null : e;
  const verdict =
    priced && l.pricePaise ? (l.pricePaise < priced.lowPaise ? "below" : l.pricePaise > priced.highPaise ? "above" : "within") : null;
  return (
    <div className="space-y-6">
      {l.status === "extracting" ? <AutoRefresh seconds={1} /> : null}
      <div>
        <Link href="/" className="text-sm text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400">
          Listings
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{l.title ?? "New listing"}</h1>
          <Badge tone={STATUS_TONE[l.status]}>{STATUS_TEXT[l.status]}</Badge>
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Added {when(l.createdAt)}
          {l.extractedBy ? ` · read by ${l.extractedBy === "claude" ? "Claude, from the notes and photos" : "rules, from the notes"}` : ""}
        </p>
        {l.extractNote ? <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">{l.extractNote}</p> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {l.photos.length ? (
            <div className="grid grid-cols-3 gap-2">
              {l.photos.map((p) => (
                <img
                  key={p.id}
                  src={`/photos/${l.id}/${p.id}`}
                  alt={`Photo ${p.position} of the machine`}
                  className="aspect-[3/2] w-full rounded-md object-cover"
                />
              ))}
            </div>
          ) : null}
          {l.status === "extracting" || l.status === "draft" ? (
            <section className={box}>
              <p className="text-sm">{l.status === "extracting" ? "Reading the notes and photos…" : "Not read yet."}</p>
              <pre className="whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-400">{l.specText}</pre>
            </section>
          ) : l.status === "published" ? (
            <section className={box}>
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-zinc-500">Type</dt>
                  <dd>{l.category ? CATEGORY_TEXT[l.category] : "—"}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Hours</dt>
                  <dd>{hours(l.hours)}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Condition</dt>
                  <dd>{l.condition ? CONDITION_TEXT[l.condition] : "—"}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">City</dt>
                  <dd>{l.city ?? "—"}</dd>
                </div>
              </dl>
              <p className="text-sm">{l.description}</p>
            </section>
          ) : (
            <EditForm listing={l} />
          )}
        </div>

        <aside className="space-y-4">
          <section className={box}>
            <h2 className="font-medium">Price estimate</h2>
            {priced ? (
              <>
                <p className="text-3xl font-semibold tabular-nums">{lakh(priced.midPaise)}</p>
                <p className="text-sm">
                  Range {lakh(priced.lowPaise)} to {lakh(priced.highPaise)}
                </p>
                <p className="text-xs text-zinc-500">
                  The middle half of {basis(priced)}, each adjusted to this machine&apos;s year and hours.
                </p>
              </>
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{"reason" in e ? e.reason : null}</p>
            )}
          </section>
          {l.status === "ready" ? (
            <section className={box}>
              <h2 className="font-medium">Publish</h2>
              <PublishForm id={l.id} suggested={priced ? String(Math.round(priced.midPaise / 100 / 5000) * 5000) : ""} />
            </section>
          ) : null}
          {l.status === "published" && l.slug ? (
            <section className={box}>
              <h2 className="font-medium">Published</h2>
              <p className="text-2xl font-semibold tabular-nums">{l.pricePaise ? rupees(l.pricePaise) : ""}</p>
              {verdict ? <p className="text-sm">{VERDICT_TEXT[verdict]}</p> : null}
              <Link href={`/l/${l.slug}`} className="text-sm underline">
                Open the public page
              </Link>
            </section>
          ) : null}
          {l.status === "ready" || l.status === "failed" ? <ReadAgain id={l.id} /> : null}
        </aside>
      </div>

      {priced ? (
        <section className="space-y-2">
          <h2 className="font-medium">Nearest sales</h2>
          <Table head={["Machine", "Hours", "Sold for", "As this machine", "Sold"]}>
            {priced.comps.map((c) => (
              <tr key={c.id}>
                <Td>
                  {c.year} {c.make} {c.model}
                  {c.city ? <span className="text-zinc-500"> · {c.city}</span> : null}
                </Td>
                <Td className="tabular-nums">{c.hours?.toLocaleString("en-IN") ?? "—"}</Td>
                <Td className="tabular-nums">{lakh(c.pricePaise)}</Td>
                <Td className="tabular-nums">{lakh(c.adjustedPaise)}</Td>
                <Td>{c.soldOn ? day(c.soldOn) : "—"}</Td>
              </tr>
            ))}
          </Table>
        </section>
      ) : null}
    </div>
  );
}
