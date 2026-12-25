// Writes a made-up dealer's sales sheet: 640 used machines sold across India in 2024 to 2026. Seeded, so every run is the same.
// Usage: node demo/make-comps.mjs comps.csv
import { writeFileSync } from "node:fs";

const out = process.argv[2] ?? "comps.csv";
let seed = 33;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rand() * a.length)];

// Type, make, model, price new in lakh, hours a year of normal work.
const MODELS = [
  ["Backhoe Loader", "JCB", "3DX", 32, 1100],
  ["Backhoe Loader", "JCB", "3DX Super", 35, 1100],
  ["Backhoe Loader", "JCB", "4DX", 38, 1100],
  ["Backhoe Loader", "CAT", "424B", 30, 1000],
  ["Backhoe Loader", "Mahindra", "EarthMaster SX", 26, 1000],
  ["Backhoe Loader", "Case", "770EX", 29, 1000],
  ["Excavator", "Tata Hitachi", "EX200", 70, 1800],
  ["Excavator", "Komatsu", "PC210", 85, 1800],
  ["Excavator", "Hyundai", "R215", 75, 1700],
  ["Excavator", "JCB", "JS205", 72, 1700],
  ["Excavator", "CAT", "320D", 95, 1800],
  ["Tractor", "Mahindra", "575 DI", 7.5, 600],
  ["Tractor", "Swaraj", "744 FE", 7.2, 600],
  ["Tractor", "Sonalika", "DI 745", 6.8, 600],
  ["Tractor", "John Deere", "5310", 9, 650],
  ["Wheel Loader", "CAT", "950", 120, 1500],
  ["Wheel Loader", "L&T", "9020", 60, 1400],
  ["Crane", "ACE", "14XW", 22, 1200],
  ["Compactor", "Case", "1107EX", 32, 900],
];
const CITIES = [
  "Pune",
  "Mumbai",
  "Nashik",
  "Nagpur",
  "Ahmedabad",
  "Surat",
  "Indore",
  "Hyderabad",
  "Bengaluru",
  "Chennai",
  "Jaipur",
  "Lucknow",
  "Raipur",
];
const rupees = (n) => new Intl.NumberFormat("en-IN").format(n);

const rows = ["Stock No,Type,Make,Model,Year,Hours,Sold Price (INR),City,Sold On"];
for (let i = 1; i <= 640; i++) {
  const [type, make, model, newLakh, perYear] = pick(MODELS);
  const year = 2012 + Math.floor(rand() * 14);
  const sold = new Date(Date.UTC(2024, 0, 1) + Math.floor(rand() * 900) * 86_400_000);
  const age = sold.getUTCFullYear() - year + 0.5;
  const hours = Math.max(200, Math.round((perYear * age * (0.6 + rand() * 0.8)) / 10) * 10);
  // About 8% a year, a little more for heavy use, and the noise of a real yard.
  const lakh = newLakh * 0.92 ** age * (1 - (0.03 * (hours - perYear * age)) / 1000) * (0.9 + rand() * 0.2);
  const price = Math.round((lakh * 1e5) / 5000) * 5000;
  rows.push(
    `PE-${String(i).padStart(4, "0")},${type},${make},${model},${year},${rand() < 0.08 ? "" : hours},"${rupees(price)}",${pick(CITIES)},${sold.toISOString().slice(0, 10)}`,
  );
}
writeFileSync(out, rows.join("\n") + "\n");
console.log(`${out}: ${rows.length - 1} sales, ${new Set(MODELS.map((m) => m[2])).size} models`);
