import { describe, expect, test } from "bun:test";
import { billedInterval, PLAN_DETAILS, planMove } from "./plan-details";

describe("billedInterval", () => {
  test.each([
    ["basic", "month", "month"],
    ["basic", "year", "month"],
    ["starter", "year", "year"],
    ["pro", "month", "month"],
  ] as const)("%s with %s picked is billed %s", (plan, wanted, billed) => {
    expect(billedInterval(plan, wanted)).toBe(billed);
  });
});

describe("planMove", () => {
  test.each([
    ["basic", "starter", "up"],
    ["basic", "pro", "up"],
    ["starter", "pro", "up"],
    ["pro", "starter", "down"],
    ["pro", "basic", "down"],
    ["starter", "basic", "down"],
    ["starter", "starter", "same"],
  ] as const)("%s to %s is %s", (from, to, move) => {
    expect(planMove(from, to)).toBe(move);
  });
});

describe("Basic highlights", () => {
  test("state the real team size and storage in glossary words", () => {
    const text = PLAN_DETAILS.basic.highlights.join("\n");
    expect(text).toContain("Just you on the team");
    expect(text).toContain("10 GB for modules and 20 GB for media");
    expect(text).not.toMatch(/instance|assets|add-on/i);
  });
});
