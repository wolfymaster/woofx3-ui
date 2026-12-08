import { describe, expect, test } from "bun:test";
import { billedInterval, planMove } from "./plan-details";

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
