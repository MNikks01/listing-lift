import { describe, expect, it } from "vitest";
import { basis, day, hours, lakh, rupees, toPaise, when } from "../src/lib/format";

describe("format", () => {
  it("writes rupees the Indian way", () => {
    expect(rupees(18_50_000_00)).toBe("₹18,50,000");
    expect(lakh(18_50_000_00)).toBe("₹18.5 lakh");
    expect(lakh(1_23_45_678_00)).toBe("₹123.46 lakh");
  });
  it("reads an asking price as dealers type it", () => {
    expect(toPaise("18,50,000")).toBe(18_50_000_00);
    expect(toPaise("₹ 18.5 lakh")).toBe(18_50_000_00);
    expect(toPaise("1.2 crore")).toBe(1_20_00_000_00);
    expect(toPaise("Rs. 950000")).toBe(9_50_000_00);
    for (const bad of ["", "abc", "-5", "0", "18 lakhs please"]) expect(toPaise(bad)).toBeUndefined();
  });
  it("writes dates, hours and an estimate's basis", () => {
    expect(day("2026-11-14")).toBe("14 Nov 2026");
    expect(when("2026-12-22T09:00:00Z")).toBe("22 Dec 2026, 09:00 UTC");
    expect(hours(null)).toBe("hours not given");
    expect(hours(6450)).toBe("6,450 hours");
    expect(basis({ lowPaise: 1, midPaise: 2, highPaise: 3, basis: "make", count: 1, comps: [] })).toBe("from 1 sale of the same make");
  });
});
