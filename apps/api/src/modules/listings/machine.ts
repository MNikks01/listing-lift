import { z } from "zod";

export const CATEGORIES = [
  "backhoe_loader",
  "excavator",
  "wheel_loader",
  "skid_steer",
  "tractor",
  "crane",
  "compactor",
  "motor_grader",
  "concrete_mixer",
  "forklift",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];
export const CONDITIONS = ["excellent", "good", "fair", "needs_work"] as const;

export const LABELS: Record<Category, string> = {
  backhoe_loader: "backhoe loader",
  excavator: "excavator",
  wheel_loader: "wheel loader",
  skid_steer: "skid steer loader",
  tractor: "tractor",
  crane: "crane",
  compactor: "compactor",
  motor_grader: "motor grader",
  concrete_mixer: "concrete mixer",
  forklift: "forklift",
  other: "machine",
};

/** Words that name each category in a dealer's notes, most specific first. */
const CATEGORY_WORDS: [Category, RegExp][] = [
  ["backhoe_loader", /\b(backhoe|back hoe|bhl|3dx|jcb 3d|loader backhoe)\b/i],
  ["skid_steer", /\bskid[ -]?steer\b/i],
  ["wheel_loader", /\bwheel loader\b/i],
  ["excavator", /\b(excavator|poclain|pc ?\d{3}|ex ?\d{3})\b/i],
  ["motor_grader", /\b(motor )?grader\b/i],
  ["compactor", /\b(compactor|roller)\b/i],
  ["concrete_mixer", /\b(concrete mixer|transit mixer|mixer)\b/i],
  ["forklift", /\bforklift\b/i],
  ["crane", /\b(crane|hydra)\b/i],
  ["tractor", /\btractor\b/i],
];

/** Makes sold in India, as dealers write them, to one spelling each. */
export const MAKES: [string, RegExp][] = [
  ["JCB", /\bjcb\b/i],
  ["Tata Hitachi", /\b(tata hitachi|tata-hitachi|hitachi)\b/i],
  ["Komatsu", /\bkomatsu\b/i],
  ["CAT", /\b(cat|caterpillar)\b/i],
  ["Mahindra", /\bmahindra\b/i],
  ["Escorts", /\bescorts\b/i],
  ["Sonalika", /\bsonalika\b/i],
  ["Swaraj", /\bswaraj\b/i],
  ["John Deere", /\bjohn deere\b/i],
  ["New Holland", /\bnew holland\b/i],
  ["Kubota", /\bkubota\b/i],
  ["Eicher", /\beicher\b/i],
  ["ACE", /\b(ace|action construction)\b/i],
  ["Hyundai", /\bhyundai\b/i],
  ["Volvo", /\bvolvo\b/i],
  ["Kobelco", /\bkobelco\b/i],
  ["SANY", /\bsany\b/i],
  ["L&T", /\b(l&t|l & t|larsen)\b/i],
  ["Case", /\bcase\b/i],
  ["Schwing Stetter", /\b(schwing|stetter)\b/i],
  ["Bull", /\bbull\b/i],
];

export const CITIES = [
  "Mumbai",
  "Delhi",
  "Bengaluru",
  "Hyderabad",
  "Chennai",
  "Kolkata",
  "Pune",
  "Ahmedabad",
  "Jaipur",
  "Lucknow",
  "Nagpur",
  "Indore",
  "Surat",
  "Coimbatore",
  "Ludhiana",
  "Raipur",
  "Bhubaneswar",
  "Guwahati",
  "Patna",
  "Ranchi",
  "Vadodara",
  "Nashik",
];
const CITY_ALIASES: [string, RegExp][] = [
  ["Bengaluru", /\bbangalore\b/i],
  ["Mumbai", /\bbombay\b/i],
  ["Kolkata", /\bcalcutta\b/i],
  ["Chennai", /\bmadras\b/i],
  ["Delhi", /\b(new delhi|ncr)\b/i],
];

export const categoryOf = (text: string): Category | null => CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;
export const makeOf = (text: string): string | null => MAKES.find(([, re]) => re.test(text))?.[0] ?? null;
export const cityOf = (text: string): string | null =>
  CITIES.find((c) => new RegExp(`\\b${c}\\b`, "i").test(text)) ?? CITY_ALIASES.find(([, re]) => re.test(text))?.[0] ?? null;
/** A make as typed, to the spelling comps use; unknown makes are kept as given. */
export const canonicalMake = (make: string) => makeOf(make) ?? make.trim();

const short = (max: number) => z.string().trim().min(1).max(max);
/** What was read from a listing's notes and photos. Every field may be missing; the dealer fills the gaps. */
export const Extraction = z.object({
  category: z.enum(CATEGORIES).nullable(),
  make: short(60).nullable(),
  model: short(60).nullable(),
  year: z.number().int().min(1950).max(2100).nullable(),
  hours: z.number().int().min(0).max(500_000).nullable(),
  condition: z.enum(CONDITIONS).nullable(),
  city: short(60).nullable(),
  features: z.array(short(120)).max(10),
  issues: z.array(short(120)).max(10),
  title: short(120),
  description: short(2000),
});
export type Extraction = z.infer<typeof Extraction>;

export const titleOf = (e: Pick<Extraction, "category" | "make" | "model" | "year">) =>
  [e.year, e.make, e.model, e.category ? LABELS[e.category] : null].filter(Boolean).join(" ") || "Used machine";
