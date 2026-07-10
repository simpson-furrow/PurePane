import { describe, expect, it } from "vitest";
import { localIsoTimestamp } from "../src/shared/time";

describe("localIsoTimestamp", () => {
  it("uses ISO 8601 local time with an explicit system offset", () => {
    const date = new Date(2026, 6, 10, 9, 8, 7);
    const output = localIsoTimestamp(date);
    expect(output).toMatch(/^2026-07-10T09:08:07[+-]\d{2}:\d{2}$/);
    expect(output.endsWith("Z")).toBe(false);
  });
});
