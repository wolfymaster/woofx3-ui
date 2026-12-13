import { describe, expect, test } from "bun:test";
import { describeAccountAge } from "./account-age";

const NOW = Date.parse("2026-12-13T00:00:00Z");

describe("describeAccountAge", () => {
  test.each([
    ["years, rounded down", "2019-04-02T10:00:00Z", "7 years"],
    ["one year", "2025-11-01T00:00:00Z", "1 year"],
    ["months", "2026-08-01T00:00:00Z", "4 months"],
    ["days", "2026-12-01T00:00:00Z", "12 days"],
    ["a day", "2026-12-12T00:00:00Z", "1 day"],
    ["today", "2026-12-12T20:00:00Z", "0 days"],
  ])("%s", (_name, createdAt, want) => {
    expect(describeAccountAge(createdAt, NOW)).toBe(want);
  });

  test.each([["not a date"], ["2030-01-01T00:00:00Z"]])("%s has no age", (createdAt) => {
    expect(describeAccountAge(createdAt, NOW)).toBeNull();
  });
});
