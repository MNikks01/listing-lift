import type { Estimate, Status } from "./api";

/** "2026-12-22T09:00:00Z" as "22 Dec 2026, 09:00 UTC", so the server and the browser agree. */
export const when = (iso: string) =>
  `${new Date(iso).toLocaleString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} UTC`;

/** "2026-11-14" as "14 Nov 2026". */
export const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

/** Paise as India writes rupees: ₹18,50,000. */
export const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
/** Paise in lakh, as dealers say prices: ₹18.5 lakh. */
export const lakh = (paise: number) => `₹${(paise / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 2 })} lakh`;
/** "18.5 lakh", "₹18,50,000" or "1850000" in paise; undefined if it is not an amount. */
export function toPaise(raw: string): number | undefined {
  const s = raw
    .toLowerCase()
    .replace(/₹|rs\.?|,/g, "")
    .trim();
  const m = /^(\d+(?:\.\d+)?)\s*(lakh|lac|l|crore|cr)?$/.exec(s);
  if (!m) return undefined;
  const paise = Math.round(Number(m[1]) * (m[2] ? (m[2].startsWith("c") ? 1e7 : 1e5) : 1) * 100);
  return paise > 0 ? paise : undefined;
}

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
export const hours = (n: number | null) => (n === null ? "hours not given" : `${n.toLocaleString("en-IN")} hours`);

export const CATEGORY_TEXT: Record<string, string> = {
  backhoe_loader: "Backhoe loader",
  excavator: "Excavator",
  wheel_loader: "Wheel loader",
  skid_steer: "Skid steer loader",
  tractor: "Tractor",
  crane: "Crane",
  compactor: "Compactor",
  motor_grader: "Motor grader",
  concrete_mixer: "Concrete mixer",
  forklift: "Forklift",
  other: "Other",
};
export const CONDITION_TEXT: Record<string, string> = { excellent: "Excellent", good: "Good", fair: "Fair", needs_work: "Needs work" };

export const STATUS_TEXT: Record<Status, string> = {
  draft: "Draft",
  extracting: "Reading",
  ready: "Ready to publish",
  failed: "Failed",
  published: "Published",
};
export const STATUS_TONE = { draft: "neutral", extracting: "warn", ready: "good", failed: "bad", published: "good" } as const;

export const BASIS_TEXT = { model: "the same model", make: "the same make", category: "the same type" } as const;

/** One line on where an estimate came from: "from 22 sales of the same model". */
export const basis = (e: Exclude<Estimate, { reason: string }>) => `from ${count(e.count, "sale")} of ${BASIS_TEXT[e.basis]}`;

export const VERDICT_TEXT = {
  below: "Priced below the market range",
  within: "Priced within the market range",
  above: "Priced above the market range",
} as const;
