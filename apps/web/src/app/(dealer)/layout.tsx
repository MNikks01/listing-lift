import Link from "next/link";
import type { ReactNode } from "react";

const tab = "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100";

export default function DealerLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-4 text-sm">
          <Link href="/" className="font-semibold">
            Listing Lift
          </Link>
          <Link href="/" className={tab}>
            Listings
          </Link>
          <Link href="/comps" className={tab}>
            Sales
          </Link>
          <Link href="/new" className={`${tab} ml-auto`}>
            New listing
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </>
  );
}
