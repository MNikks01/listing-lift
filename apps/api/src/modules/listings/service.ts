import type { Logger } from "pino";
import type { Metrics } from "../../lib/metrics.js";
import { backoffMs } from "../../lib/retry.js";
import { estimate, type Estimate, type NoEstimate } from "../comps/estimate.js";
import type { CompRepository } from "../comps/repository.js";
import type { Extractor } from "./claude.js";
import { canonicalMake, type Extraction, titleOf } from "./machine.js";
import type { Claimed, Listing, ListingRepository } from "./repository.js";
import { readSpec } from "./rules.js";

/** The price range for a listing, from the dealer's own comps. */
export async function priceListing(comps: Pick<CompRepository, "forMachine">, owner: number, l: Listing): Promise<Estimate | NoEstimate> {
  if (!l.category || !l.make || !l.model || l.year === null) return { reason: "Needs type, make, model and year to price" };
  const m = { category: l.category, make: l.make, model: l.model, year: l.year, hours: l.hours };
  return estimate(m, await comps.forMachine(owner, m));
}

/** Makes go to the spelling comps use, so "caterpillar" is priced against CAT sales. */
const tidy = (e: Extraction): Extraction => {
  const make = e.make ? canonicalMake(e.make) : null;
  return { ...e, make, title: e.title || titleOf({ ...e, make }) };
};

export interface ExtractDeps {
  listings: Pick<ListingRepository, "photos" | "saveExtraction" | "retry">;
  extractor: Extractor;
  metrics: Metrics;
  log: Logger;
  maxAttempts: number;
}

/**
 * Reads one claimed listing. Claude reads the photos and notes; a failed call is retried with backoff, and after the
 * last attempt, or with no API key, the rules read the notes instead, so a listing is never stuck.
 */
export async function extractListing(job: Claimed, d: ExtractDeps): Promise<void> {
  if (d.extractor.enabled) {
    try {
      const photos = await d.listings.photos(job.id);
      const e = await d.metrics.track("claude", () => d.extractor.extract(job.specText, photos));
      await d.listings.saveExtraction(job.id, tidy(e), "claude", null);
      d.metrics.extractions.inc({ by: "claude" });
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (job.attempts < d.maxAttempts) {
        d.log.warn({ err, listingId: job.id, attempt: job.attempts }, "extraction failed; retrying");
        d.metrics.extractions.inc({ by: "retry" });
        return d.listings.retry(job.id, message, backoffMs(job.attempts));
      }
      d.log.error({ err, listingId: job.id }, "extraction failed on its last attempt; reading the notes by rules");
      await d.listings.saveExtraction(
        job.id,
        tidy(readSpec(job.specText)),
        "rules",
        `Claude failed ${job.attempts} times (${message.slice(0, 200)}): read from the notes by rules, photos not read`,
      );
      d.metrics.extractions.inc({ by: "fallback" });
      return;
    }
  }
  await d.listings.saveExtraction(
    job.id,
    tidy(readSpec(job.specText)),
    "rules",
    "No Anthropic API key: read from the notes by rules, photos not read",
  );
  d.metrics.extractions.inc({ by: "rules" });
}
