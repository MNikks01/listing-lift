import { notFound } from "next/navigation";
import { CATEGORY_TEXT, CONDITION_TEXT, count, hours, rupees, VERDICT_TEXT } from "@/lib/format";
import { publicListing } from "@/lib/public";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const data = await publicListing((await params).slug);
  return { title: data?.listing.title ?? "Listing not found", robots: { index: true, follow: false } };
}

export default async function PublicListing({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await publicListing(slug);
  if (!data) notFound();
  const { listing: l, priceCheck } = data;
  const facts: [string, string][] = [
    ["Type", l.category ? CATEGORY_TEXT[l.category]! : "—"],
    ["Make", l.make ?? "—"],
    ["Model", l.model ?? "—"],
    ["Year", l.year ? String(l.year) : "—"],
    ["Hours", hours(l.hours)],
    ["Condition", l.condition ? CONDITION_TEXT[l.condition]! : "—"],
    ["Location", l.city ?? "—"],
  ];
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold">{l.title}</h1>
        <div className="text-right">
          <p className="text-3xl font-semibold tabular-nums">{l.pricePaise ? rupees(l.pricePaise) : "Price on request"}</p>
          {priceCheck ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {VERDICT_TEXT[priceCheck.verdict]} of {count(priceCheck.comps, "similar sale")}
            </p>
          ) : null}
        </div>
      </div>
      {l.photos.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {l.photos.map((n) => (
            <img
              key={n}
              src={`/l/${slug}/photos/${n}`}
              alt={`Photo ${n} of the ${l.title}`}
              className="aspect-[3/2] w-full rounded-lg object-cover"
            />
          ))}
        </div>
      ) : null}
      <dl className="grid grid-cols-2 gap-4 rounded-lg border border-zinc-200 p-4 text-sm sm:grid-cols-4 dark:border-zinc-800">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-zinc-500">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <p>{l.description}</p>
      <div className="grid gap-6 sm:grid-cols-2">
        {l.features.length ? (
          <section>
            <h2 className="font-medium">Good points</h2>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {l.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </section>
        ) : null}
        {l.issues.length ? (
          <section>
            <h2 className="font-medium">Known issues</h2>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {l.issues.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}
