import { describe, expect, it } from "vitest";
import { adjust, type Comp, estimate, quantile, verdict } from "../../src/modules/comps/estimate.js";
import { readComps } from "../../src/modules/comps/read.js";
import { canonicalMake, categoryOf, cityOf } from "../../src/modules/listings/machine.js";
import { readSpec } from "../../src/modules/listings/rules.js";

const NOTES = `JCB 3DX Super backhoe loader, 2019 model
HMR 6,450 hrs, single owner, Pune
- New rear tyres fitted 2025
- AC cabin, 4WD
- Minor hydraulic leak at boom cylinder
Good condition, all papers clear`;

describe("readSpec", () => {
  it("reads a dealer's notes", () => {
    const e = readSpec(NOTES);
    expect(e).toMatchObject({
      category: "backhoe_loader",
      make: "JCB",
      model: "3DX Super",
      year: 2019,
      hours: 6450,
      condition: "good",
      city: "Pune",
    });
    expect(e.title).toBe("2019 JCB 3DX Super backhoe loader");
    expect(e.issues).toEqual(["Minor hydraulic leak at boom cylinder"]);
    expect(e.features).toContain("New rear tyres fitted 2025");
  });
  it("joins a model written with a space and finds other spellings", () => {
    const e = readSpec("Komatsu PC 210 excavator for sale, year 2016, 9800 hours, Bangalore. Needs undercarriage repair");
    expect(e).toMatchObject({
      category: "excavator",
      make: "Komatsu",
      model: "PC210",
      year: 2016,
      hours: 9800,
      city: "Bengaluru",
      condition: "needs_work",
    });
  });
  it("splits notes written as one paragraph", () => {
    const e = readSpec(
      "JCB 3DX Super backhoe loader, 2019 model. HMR 6,450 hrs, Pune. New rear tyres fitted 2025; AC cabin; Minor hydraulic leak at boom cylinder. Good condition.",
    );
    expect(e.features).toEqual(["New rear tyres fitted 2025", "AC cabin"]);
    expect(e.issues).toEqual(["Minor hydraulic leak at boom cylinder"]);
    expect(e.description).toMatch(/^JCB 3DX Super backhoe loader, 2019 model\. HMR 6,450 hrs, Pune\. .* Good condition\.$/);
  });
  it("leaves out what it cannot read", () => {
    const e = readSpec("Selling my machine, call for details");
    expect(e).toMatchObject({ category: null, make: null, model: null, year: null, hours: null, city: null, title: "Used machine" });
  });
  it("knows makes and cities by other names", () => {
    expect(canonicalMake("caterpillar")).toBe("CAT");
    expect(canonicalMake("Unknown Co")).toBe("Unknown Co");
    expect(categoryOf("Mahindra 575 DI tractor")).toBe("tractor");
    expect(cityOf("yard in Bombay")).toBe("Mumbai");
  });
});

const comp = (id: number, o: Partial<Comp>): Comp => ({
  id,
  category: "backhoe_loader",
  make: "JCB",
  model: "3DX",
  year: 2019,
  hours: 6000,
  pricePaise: 20_00_000_00,
  city: null,
  soldOn: null,
  ...o,
});
const machine = { category: "backhoe_loader", make: "JCB", model: "3DX", year: 2019, hours: 6000 };

describe("estimate", () => {
  it("adjusts a comp for age and hours", () => {
    expect(adjust(comp(1, {}), machine)).toBe(20_00_000_00);
    // The comp is a year newer: this machine is worth 8% less.
    expect(adjust(comp(1, { year: 2020 }), machine)).toBe(18_40_000_00);
    // 2,000 more hours on this machine: 6% less.
    expect(adjust(comp(1, { hours: 4000 }), machine)).toBe(18_80_000_00);
    // Never more than half off, however far apart.
    expect(adjust(comp(1, { year: 2035 }), machine)).toBe(10_00_000_00);
  });
  it("interpolates quantiles", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(3);
    expect(quantile([10, 20], 0.25)).toBe(13);
  });
  it("uses the same model when there are enough comps", () => {
    const comps = [
      comp(1, { pricePaise: 18e8 }),
      comp(2, { pricePaise: 20e8 }),
      comp(3, { pricePaise: 22e8 }),
      comp(4, { make: "CAT", pricePaise: 90e8 }),
    ];
    const e = estimate(machine, comps);
    expect(e).toMatchObject({ basis: "model", count: 3, lowPaise: 19e8, midPaise: 20e8, highPaise: 21e8 });
    if ("reason" in e) throw new Error("no estimate");
    expect(verdict(25e8, e)).toBe("above");
    expect(verdict(20e8, e)).toBe("within");
  });
  it("widens to the make, then the category", () => {
    const make = [comp(1, { model: "4DX" }), comp(2, { model: "2DX" }), comp(3, { model: "3DX" })];
    expect(estimate(machine, make)).toMatchObject({ basis: "make", count: 3 });
    const category = [comp(1, { make: "CAT" }), comp(2, { make: "Case" }), comp(3, { make: "JCB", model: "4DX" })];
    expect(estimate(machine, category)).toMatchObject({ basis: "category" });
  });
  it("says so when there are too few comps", () => {
    expect(estimate(machine, [comp(1, {}), comp(2, { category: "excavator" })])).toHaveProperty("reason");
  });
});

describe("readComps", () => {
  it("reads a sales sheet and skips bad rows", () => {
    const r = readComps(
      [
        "Stock No,Type,Make,Model,Year,Hours,Sold Price (INR),City,Sold On",
        'S1,Backhoe Loader,jcb,3dx,2018,7200,"₹18,50,000",Pune,2026-03-02',
        "S2,Excavator,Komatsu,PC210,20x6,,30 lakh,Pune,",
        "S3,tractor,Mahindra,575 DI,2020,,6.2 lakh,,",
      ].join("\n"),
      100,
    );
    expect(r.comps).toEqual([
      expect.objectContaining({
        ref: "S1",
        category: "backhoe_loader",
        make: "JCB",
        model: "3DX",
        year: 2018,
        hours: 7200,
        pricePaise: 18_50_000_00,
        soldOn: "2026-03-02",
      }),
      expect.objectContaining({ ref: "S3", category: "tractor", make: "Mahindra", model: "575 DI", pricePaise: 6_20_000_00, hours: null }),
    ]);
    expect(r.problems).toEqual([{ row: 3, reason: "year is not a year" }]);
  });
});
