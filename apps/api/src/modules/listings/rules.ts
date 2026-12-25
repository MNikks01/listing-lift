import { categoryOf, cityOf, CONDITIONS, type Extraction, makeOf, MAKES, titleOf } from "./machine.js";

const num = (s: string) => Number(s.replace(/[,\s]/g, ""));

/** The model: the word or two after the make, such as "3DX Super" in "JCB 3DX Super" or "PC210" in "Komatsu PC 210". */
function modelAfter(text: string, make: string): string | null {
  const at = MAKES.find(([m]) => m === make)![1].exec(text);
  if (!at) return null;
  const words = text
    .slice(at.index + at[0].length)
    .split(/[\s,;:()]+/)
    .filter(Boolean)
    .slice(0, 3);
  let model = words[0]?.replace(/[^\w-]/g, "") ?? "";
  if (!model || /^(backhoe|excavator|loader|tractor|crane|for|sale|year|model|in|with|machine)$/i.test(model)) return null;
  let next = 1;
  if (/^[a-z]{1,3}$/i.test(model) && /^\d{2,4}[a-z]?$/i.test(words[1] ?? "")) [model, next] = [model + words[1]!, 2];
  model = model.toUpperCase();
  const trim = words[next] ?? "";
  if (/^(super|plus|eco|xtra|xpert|di|lc|nxt|turbo)$/i.test(trim)) model += ` ${trim[0]!.toUpperCase()}${trim.slice(1).toLowerCase()}`;
  return model;
}

const YEAR = /\b(?:year|yr|model|mfg|manufactured|made)\b\D{0,12}((?:19|20)\d{2})\b|\b((?:19|20)\d{2})\s*(?:model|make|mfg)\b/i;
const HOURS = /\b(\d{1,3}(?:[, ]?\d{3})*|\d+)\s*(?:hrs?|hours?|hmr)\b|\b(?:hmr|hours?|hrs?)\b\D{0,6}(\d{1,3}(?:[, ]?\d{3})*|\d+)/i;

/** Reads what it can from a dealer's notes without a model. Photos are not looked at. */
export function readSpec(text: string): Extraction {
  const make = makeOf(text);
  const y = YEAR.exec(text) ?? /\b(20[0-3]\d|19[89]\d)\b/.exec(text);
  const year = y ? Number(y[1] ?? y[2]) : null;
  const h = HOURS.exec(text);
  const hours = h ? num(h[1] ?? h[2]!) : null;
  const lower = text.toLowerCase();
  const condition =
    CONDITIONS.find((c) => lower.includes(c.replace("_", " "))) ??
    (/\b(mint|like new)\b/.test(lower) ? "excellent" : /\b(repair|not working|needs)\b/.test(lower) ? "needs_work" : null);
  const lines = text
    .split(/\r?\n|;|•|\.\s+/)
    .map((l) =>
      l
        .replace(/^[\s*-]+/, "")
        .replace(/\.$/, "")
        .trim(),
    )
    .filter((l) => l.length > 2);
  const flagged = (re: RegExp) =>
    lines
      .filter((l) => re.test(l))
      .slice(0, 10)
      .map((l) => l.slice(0, 120));
  const base = { category: categoryOf(text), make, model: make ? modelAfter(text, make) : null, year };
  return {
    ...base,
    hours: hours !== null && Number.isFinite(hours) && hours <= 500_000 ? hours : null,
    condition,
    city: cityOf(text),
    features: flagged(/\b(new|fitted|with|ac|cabin|4wd|4x4|tyres?|tires?|bucket|breaker|attachment|service)\b/i),
    issues: flagged(/\b(leak|repair|crack|worn|replace|dent|not working|issue|problem|weld)\b/i),
    title: titleOf(base),
    description: lines.length ? `${lines.join(". ")}.`.slice(0, 2000) : "No notes given.",
  };
}
