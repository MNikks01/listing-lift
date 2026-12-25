import { expect, test } from "@playwright/test";

// Runs against a running stack (docker compose up) whose web app has WEB_API_KEY set. Each run imports its own sales
// and adds its own listing; with no ANTHROPIC_API_KEY the rules read it.
test.describe.configure({ mode: "serial" });

const run = Date.now() % 100_000;
const model = `E2E${run}`;
const sales = [
  "Stock No,Type,Make,Model,Year,Hours,Sold Price (INR)",
  ...[18, 20, 22].map((l, i) => `E2E-${run}-${i},Excavator,Komatsu,${model},2018,8000,${l} lakh`),
].join("\n");
// A PNG header is enough: the API sniffs the type from the first bytes.
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(String(run))]);
let publicUrl = "";

test("pages send security headers and the workspace stays out of search engines", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(await res.text()).toContain('<meta name="robots" content="noindex, nofollow"');
});

test("a dealer imports past sales", async ({ page }) => {
  await page.goto("/comps");
  await page.getByLabel("Sales sheet (CSV)").setInputFiles({ name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from(sales) });
  await expect(page.getByText("Added 3 sales.")).toBeVisible();
});

test("a dealer adds notes and a photo, and gets a read, priced listing", async ({ page }) => {
  await page.goto("/new");
  await page.getByLabel(/Your notes/).fill(`Komatsu ${model} excavator, year 2018, 8000 hours, Nagpur. Good condition, new bucket teeth.`);
  await page.getByLabel(/Photos/).setInputFiles({ name: "side.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Read and price it" }).click();
  await expect(page.getByText("Ready to publish")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Komatsu");
  await expect(page.getByRole("spinbutton", { name: "Year" })).toHaveValue("2018");
  await expect(page.getByText("Range ₹19 lakh to ₹21 lakh")).toBeVisible();
  await expect(page.getByText("The middle half of from 3 sales of the same model", { exact: false })).toBeVisible();
  await expect(page.getByRole("img", { name: "Photo 1 of the machine" })).toBeVisible();

  // A year newer is worth more; the estimate follows the edit.
  await page.getByRole("spinbutton", { name: "Year" }).fill("2019");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved; the estimate is updated")).toBeVisible();
  await expect(page.getByText("Range ₹20.65 lakh to ₹22.83 lakh")).toBeVisible();

  await page.getByLabel(/Asking price/).fill("21.5 lakh");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Priced within the market range")).toBeVisible();
  publicUrl = (await page.getByRole("link", { name: "Open the public page" }).getAttribute("href"))!;
});

test("a buyer sees the public listing, with its facts, price check and photos", async ({ page }) => {
  await page.goto(publicUrl);
  await expect(page.getByRole("heading", { name: `2018 Komatsu ${model.toUpperCase()} excavator` })).toBeVisible();
  // The title is the dealer's own words; the year field holds the correction.
  await expect(page.getByText("2019", { exact: true })).toBeVisible();
  await expect(page.getByText("₹21,50,000")).toBeVisible();
  await expect(page.getByText("Priced within the market range of 3 similar sales")).toBeVisible();
  await expect(page.getByRole("img", { name: /Photo 1 of/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Good points" })).toBeVisible();
  expect(await page.content()).not.toContain("noindex");
});

test("an unknown page is a 404", async ({ page }) => {
  expect((await page.goto("/listings/999999999"))?.status()).toBe(404);
  expect((await page.goto("/l/not-a-real-listing"))?.status()).toBe(404);
});
