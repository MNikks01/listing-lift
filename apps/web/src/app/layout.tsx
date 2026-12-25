import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Listing Lift", template: "%s · Listing Lift" },
  description: "Turn a dealer's notes and photos of a used machine into a priced listing.",
  // A dealer's workspace: keep it out of search engines and Referer headers. Public listing pages opt back in.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// The API key exists only at run time: a page rendered during the build would say forever that it is missing.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">{children}</body>
    </html>
  );
}
