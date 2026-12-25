import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";

const base = { DATABASE_URL: "postgres://u:p@localhost:5432/db" };

describe("loadConfig", () => {
  it("applies safe defaults", () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({
      PORT: 3000,
      WRITE_RATE_LIMIT_PER_MINUTE: 120,
      EXTRACT_RATE_LIMIT_PER_MINUTE: 20,
      MAX_PHOTO_BYTES: 5 * 1024 * 1024,
    });
    expect(c.ANTHROPIC_API_KEY).toBeUndefined();
  });
  it("treats empty strings as unset", () => {
    const c = loadConfig({ ...base, ANTHROPIC_API_KEY: "", SENTRY_DSN: "" });
    expect(c.ANTHROPIC_API_KEY).toBeUndefined();
    expect(c.SENTRY_DSN).toBeUndefined();
  });
  it("fails fast on bad values", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    // Claude takes images up to 5 MB; a larger limit would accept photos the model then refuses.
    expect(() => loadConfig({ ...base, MAX_PHOTO_BYTES: String(6 * 1024 * 1024) })).toThrow(/MAX_PHOTO_BYTES/);
  });
});
