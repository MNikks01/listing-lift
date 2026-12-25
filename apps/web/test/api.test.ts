import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { apiGet, apiPost, apiPostText, apiPutBytes, Id, NotConfigured, PricedSchema } from "@/lib/api";

const reply = (status: number, body: unknown) => {
  const calls: RequestInit[] = [];
  const impl: typeof fetch = (_url, init) => {
    calls.push(init ?? {});
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return Object.assign(impl, { calls });
};
const Schema = z.object({ watches: z.array(z.object({ id: z.number() })) });

describe("API client", () => {
  beforeEach(() => {
    process.env.WEB_API_KEY = "ll_test";
  });
  afterEach(() => {
    delete process.env.API_URL;
    delete process.env.WEB_API_KEY;
  });

  it("sends the server-side key and validates the response", async () => {
    const f = reply(200, { watches: [] });
    expect(await apiGet("/v1/watches", Schema, f)).toEqual({ watches: [] });
    expect(f.calls[0]!.headers).toMatchObject({ authorization: "Bearer ll_test" });
    await expect(apiGet("/v1/watches", Schema, reply(200, { watches: [{ id: "x" }] }))).rejects.toThrow();
  });

  it("maps 404 to null, shows 4xx messages to forms and throws on 5xx", async () => {
    expect(await apiGet("/x", Schema, reply(404, {}))).toBeNull();
    await expect(apiGet("/x", Schema, reply(503, {}))).rejects.toThrow(/API 503/);
    expect(await apiPost("/v1/watches", {}, reply(400, { error: "text: Required" }))).toEqual({
      ok: false,
      error: "text: Required",
    });
    const invalid = {
      error: "Invalid request",
      issues: { formErrors: [], fieldErrors: { label: ["Too long"], thresholdHours: ["Too small"] } },
    };
    expect(await apiPost("/v1/watches", {}, reply(400, invalid))).toEqual({
      ok: false,
      error: "label: Too long; thresholdHours: Too small",
    });
    expect(await apiPost("/v1/watches", {}, reply(201, { id: 1 }))).toEqual({ ok: true, data: { id: 1 } });
    await expect(apiPost("/v1/watches", {}, reply(500, {}))).rejects.toThrow(/API 500/);
  });

  it("refuses to run without a key or with a malformed API_URL", async () => {
    delete process.env.WEB_API_KEY;
    await expect(apiGet("/x", Schema, reply(200, {}))).rejects.toBeInstanceOf(NotConfigured);
    process.env.WEB_API_KEY = "ll_test";
    process.env.API_URL = "not a url";
    await expect(apiGet("/x", Schema, reply(200, {}))).rejects.toThrow();
  });

  it("accepts only positive integer ids", () => {
    expect(Id.safeParse("12").success).toBe(true);
    for (const bad of ["0", "-1", "1.5", "abc", "../x"]) expect(Id.safeParse(bad).success).toBe(false);
  });

  it("reads a priced listing, and refuses an unknown status", () => {
    const listing = {
      id: 3,
      status: "ready",
      specText: "JCB 3DX 2019",
      category: "backhoe_loader",
      make: "JCB",
      model: "3DX",
      year: 2019,
      hours: 6000,
      condition: "good",
      city: "Pune",
      title: "2019 JCB 3DX backhoe loader",
      description: "Ready to work.",
      features: [],
      issues: [],
      extractedBy: "rules",
      extractNote: null,
      error: null,
      pricePaise: null,
      slug: null,
      publishedAt: null,
      createdAt: "2026-12-25T09:00:00Z",
      photos: [{ id: 1, position: 1 }],
    };
    const estimate = { lowPaise: 1, midPaise: 2, highPaise: 3, basis: "model", count: 3, comps: [] };
    expect(PricedSchema.parse({ listing, estimate }).listing.photos).toHaveLength(1);
    expect(PricedSchema.parse({ listing, estimate: { reason: "Too few" } }).estimate).toEqual({ reason: "Too few" });
    expect(PricedSchema.safeParse({ listing: { ...listing, status: "sold" }, estimate }).success).toBe(false);
  });

  it("puts a photo's bytes as they are", async () => {
    const f = reply(201, { photo: { id: 1, position: 1 } });
    const bytes = new Uint8Array([0xff, 0xd8, 0xff]);
    await apiPutBytes("/v1/listings/1/photos", bytes, f);
    expect(f.calls[0]).toMatchObject({ method: "PUT", body: bytes, headers: { "content-type": "application/octet-stream" } });
  });

  it("posts a CSV file as it is, with its own content type", async () => {
    const f = reply(201, { import: {} });
    await apiPostText("/v1/comps", "type,make,model,year,price\na,b,c,2020,1", "text/csv", f);
    expect(f.calls[0]).toMatchObject({
      method: "POST",
      body: "type,make,model,year,price\na,b,c,2020,1",
      headers: { "content-type": "text/csv" },
    });
  });

  it("forwards extra headers on a GET", async () => {
    const f = reply(200, { watches: [] });
    await apiGet("/v1/listings", Schema, f, { "x-forwarded-for": "203.0.113.9" });
    expect(f.calls[0]!.headers).toMatchObject({ "x-forwarded-for": "203.0.113.9", authorization: "Bearer ll_test" });
  });
});
