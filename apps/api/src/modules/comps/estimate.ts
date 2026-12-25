/** Pure pricing: an asking-price range for a machine, from comparable sales. */

export interface Machine {
  category: string;
  make: string;
  model: string;
  year: number;
  hours: number | null;
}
export interface Comp extends Machine {
  id: number;
  pricePaise: number;
  city: string | null;
  soldOn: string | null;
}
export type Basis = "model" | "make" | "category";
export interface Estimate {
  lowPaise: number;
  midPaise: number;
  highPaise: number;
  basis: Basis;
  /** Comps the range was worked out from. */
  count: number;
  /** The nearest few, each with its price adjusted to this machine's year and hours. */
  comps: (Comp & { adjustedPaise: number })[];
}
export type NoEstimate = { reason: string };

/** Fewer comps than this at a level and the next, wider level is tried. */
export const MIN_COMPS = 3;
/** Value lost per year of age, compounded. Construction machines in India lose roughly 6 to 10% a year. */
export const PER_YEAR = 0.08;
/** Value lost per 1,000 hours more on the meter than the comp. */
export const PER_1000_HOURS = 0.03;
/** An adjustment never moves a comp's price by more than this share, so one odd comp cannot dominate. */
const MAX_SHIFT = 0.5;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A comp's price as if it were this machine: older or more hours is cheaper. */
export function adjust(comp: Comp, m: Machine): number {
  let factor = (1 - PER_YEAR) ** (comp.year - m.year);
  if (comp.hours !== null && m.hours !== null) factor *= 1 - (PER_1000_HOURS * (m.hours - comp.hours)) / 1000;
  return Math.round(comp.pricePaise * Math.min(1 + MAX_SHIFT, Math.max(1 - MAX_SHIFT, factor)));
}

/** The value at fraction q of sorted numbers, by linear interpolation. */
export function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return Math.round(sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo));
}

/**
 * Comps of the same model if there are enough, else the same make, else the same category. Each is adjusted to this
 * machine; the range is the middle half (25th to 75th percentile) and the estimate is the median.
 */
export function estimate(m: Machine, all: Comp[]): Estimate | NoEstimate {
  const levels: [Basis, (c: Comp) => boolean][] = [
    ["model", (c) => same(c.category, m.category) && same(c.make, m.make) && same(c.model, m.model)],
    ["make", (c) => same(c.category, m.category) && same(c.make, m.make)],
    ["category", (c) => same(c.category, m.category)],
  ];
  for (const [basis, match] of levels) {
    const picked = all.filter(match);
    if (picked.length < MIN_COMPS) continue;
    const adjusted = picked.map((c) => ({ ...c, adjustedPaise: adjust(c, m) }));
    const prices = adjusted.map((c) => c.adjustedPaise).sort((a, b) => a - b);
    const distance = (c: Comp) =>
      Math.abs(c.year - m.year) + (c.hours !== null && m.hours !== null ? Math.abs(c.hours - m.hours) / 2000 : 1);
    return {
      lowPaise: quantile(prices, 0.25),
      midPaise: quantile(prices, 0.5),
      highPaise: quantile(prices, 0.75),
      basis,
      count: picked.length,
      comps: adjusted.sort((a, b) => distance(a) - distance(b) || a.id - b.id).slice(0, 5),
    };
  }
  return { reason: `Fewer than ${MIN_COMPS} comps for this category: import more sales to price it` };
}

/** Where an asking price sits against the estimate. */
export function verdict(pricePaise: number, e: Estimate): "below" | "within" | "above" {
  return pricePaise < e.lowPaise ? "below" : pricePaise > e.highPaise ? "above" : "within";
}
