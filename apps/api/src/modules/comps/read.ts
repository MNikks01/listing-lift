import { createHash } from "node:crypto";
import { CsvError, parseCsv } from "../../lib/csv.js";
import { canonicalMake, CATEGORIES, type Category, categoryOf } from "../listings/machine.js";

export interface CompIn {
  ref: string;
  category: Category;
  make: string;
  model: string;
  year: number;
  hours: number | null;
  pricePaise: number;
  city: string | null;
  soldOn: string | null;
}
export interface Problem {
  row: number;
  reason: string;
}

/** Header names dealers' sheets use, to one column each. */
const COLUMNS: Record<string, RegExp> = {
  ref: /^(ref|stock( ?(no|number|id))?|id|listing id|sale id)$/,
  category: /^(type|category|machine( type)?|equipment( type)?)$/,
  make: /^(make|brand|manufacturer|oem)$/,
  model: /^model$/,
  year: /^(year|mfg( year)?|model year|yom)$/,
  hours: /^(hours?|hrs|hmr|meter|hour meter)$/,
  price: /^((sold |sale )?price( \(inr\)| inr| rs)?|amount|sold for|value)$/,
  city: /^(city|location|yard)$/,
  soldOn: /^(sold( on| date)?|sale date|date)$/,
};

/** Rupees as dealers write them: 1850000, ₹18,50,000, Rs. 18.5 lakh, 1.2 crore. In paise. */
export function parseRupees(raw: string): number | undefined {
  const s = raw
    .toLowerCase()
    .replace(/₹|rs\.?|inr|\/-/g, "")
    .replace(/,/g, "")
    .trim();
  const m = /^(\d+(?:\.\d+)?)\s*(lakh|lac|l|crore|cr)?$/.exec(s);
  if (!m) return undefined;
  const unit = m[2] ? (m[2].startsWith("c") ? 1e7 : 1e5) : 1;
  const paise = Math.round(Number(m[1]) * unit * 100);
  return paise > 0 && Number.isSafeInteger(paise) ? paise : undefined;
}

const isoDate = (raw: string) => (/^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw)) ? raw : null);

/** Reads a sheet of sales. Bad rows are skipped; up to 20 are reported. */
export function readComps(text: string, maxRows: number): { comps: CompIn[]; problems: Problem[]; skipped: number } {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new CsvError("The file is empty");
  if (rows.length > maxRows) throw new CsvError(`The file has ${rows.length} rows; the most at once is ${maxRows}`);
  const col = Object.fromEntries(
    Object.entries(COLUMNS).map(([k, re]) => [k, header.findIndex((h) => re.test(h.toLowerCase().replace(/\s+/g, " ").trim()))]),
  ) as Record<keyof typeof COLUMNS, number>;
  const missing = ["category", "make", "model", "year", "price"].filter((k) => col[k]! < 0);
  if (missing.length) throw new CsvError(`Missing columns: ${missing.join(", ")}`);
  const comps: CompIn[] = [];
  const problems: Problem[] = [];
  let skipped = 0;
  const seen = new Map<string, number>();
  rows.forEach((r, i) => {
    const cell = (k: string) => (col[k]! >= 0 ? (r[col[k]!] ?? "").trim() : "");
    const fail = (reason: string) => {
      skipped++;
      if (problems.length < 20) problems.push({ row: i + 2, reason });
    };
    const type = cell("category").toLowerCase();
    const category = categoryOf(type) ?? CATEGORIES.find((c) => c === type.replace(/\s+/g, "_"));
    if (!category) return fail("type is not a known machine type");
    if (!cell("make") || !cell("model")) return fail("make or model is empty");
    if (!/^(19|20)\d{2}$/.test(cell("year"))) return fail("year is not a year");
    const pricePaise = parseRupees(cell("price"));
    if (pricePaise === undefined) return fail("price is not an amount in rupees");
    const h = cell("hours").replace(/,/g, "");
    if (h && !/^\d{1,6}$/.test(h)) return fail("hours is not a number");
    const content = r.join("|");
    const n = (seen.get(content) ?? 0) + 1;
    seen.set(content, n);
    comps.push({
      ref: cell("ref") || `h:${createHash("sha256").update(`${content}|${n}`).digest("hex").slice(0, 32)}`,
      category,
      make: canonicalMake(cell("make")),
      model: cell("model").toUpperCase().slice(0, 60),
      year: Number(cell("year")),
      hours: h ? Number(h) : null,
      pricePaise,
      city: cell("city").slice(0, 60) || null,
      soldOn: isoDate(cell("soldOn")),
    });
  });
  return { comps, problems, skipped };
}
