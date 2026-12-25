// Draws two made-up photos of a used backhoe loader for the demo: a side view and its hour meter. No real machine or brand art.
// Usage: node demo/make-photos.mjs <folder>
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const dir = process.argv[2] ?? ".";
mkdirSync(dir, { recursive: true });

const side = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc3e6"/><stop offset="1" stop-color="#e9eef2"/></linearGradient></defs>
  <rect width="1200" height="800" fill="url(#sky)"/>
  <rect y="560" width="1200" height="240" fill="#b89a72"/>
  <rect y="560" width="1200" height="14" fill="#9c7f5b"/>
  <!-- rear arm and bucket -->
  <path d="M860 420 L1010 300 L1075 330 L1100 470" stroke="#e2a400" stroke-width="34" fill="none" stroke-linejoin="round"/>
  <path d="M1080 455 l60 35 l-25 70 l-70 -20 z" fill="#4a4a4a"/>
  <!-- loader arm and front bucket -->
  <path d="M430 430 L250 470 L200 540" stroke="#e2a400" stroke-width="30" fill="none" stroke-linejoin="round"/>
  <path d="M120 500 h110 v70 h-130 z" fill="#4a4a4a"/>
  <!-- body and cab -->
  <rect x="330" y="400" width="560" height="120" rx="16" fill="#f2b705"/>
  <rect x="330" y="400" width="200" height="120" rx="16" fill="#e2a400"/>
  <rect x="560" y="250" width="230" height="160" rx="10" fill="#333"/>
  <rect x="575" y="265" width="95" height="130" fill="#a9c9df" opacity=".85"/>
  <rect x="680" y="265" width="95" height="130" fill="#a9c9df" opacity=".75"/>
  <rect x="540" y="236" width="270" height="22" rx="6" fill="#f2b705"/>
  <rect x="380" y="330" width="16" height="70" fill="#333"/>
  <rect x="345" y="440" width="150" height="8" fill="#333" opacity=".3"/>
  <!-- wheels -->
  <circle cx="440" cy="560" r="78" fill="#222"/><circle cx="440" cy="560" r="36" fill="#f2b705"/>
  <circle cx="790" cy="545" r="98" fill="#222"/><circle cx="790" cy="545" r="44" fill="#f2b705"/>
  <rect x="860" y="470" width="60" height="70" fill="#333"/>
</svg>`;

const meter = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
  <rect width="1200" height="800" fill="#2a2a2a"/>
  <rect x="200" y="170" width="800" height="460" rx="40" fill="#111" stroke="#555" stroke-width="10"/>
  <rect x="300" y="300" width="600" height="180" rx="12" fill="#a9c79a"/>
  <text x="600" y="430" text-anchor="middle" font-family="Courier New, monospace" font-size="140" font-weight="700" fill="#1d2b1a">06450</text>
  <text x="600" y="560" text-anchor="middle" font-family="Helvetica, Arial" font-size="44" fill="#bbb">HOURS</text>
</svg>`;

for (const [name, svg] of [
  ["side.jpg", side],
  ["meter.jpg", meter],
])
  await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toFile(`${dir}/${name}`);
console.log(`${dir}/side.jpg, ${dir}/meter.jpg`);
