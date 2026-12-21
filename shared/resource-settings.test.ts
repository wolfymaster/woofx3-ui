import { describe, expect, test } from "bun:test";
import { numberSettingsProblem } from "./resource-settings";

const SCHEDULE = [
  { id: "lifetime", label: "Keeps running", type: "select" },
  { id: "interval", label: "Runs every", type: "number", min: 1, max: 40320 },
];

describe("numberSettingsProblem", () => {
  test.each([
    ["in range", { interval: 15 }, null],
    ["the lowest", { interval: 1 }, null],
    ["the highest", { interval: 40320 }, null],
    ["unset", {}, null],
    ["emptied", { interval: "" }, null],
    ["a number typed as text", { interval: "15" }, null],
    ["zero", { interval: 0 }, "Runs every must be between 1 and 40320."],
    ["negative", { interval: -5 }, "Runs every must be between 1 and 40320."],
    ["too large", { interval: 99999999 }, "Runs every must be between 1 and 40320."],
    ["not a number", { interval: "soon" }, "Runs every must be a number."],
    ["not finite", { interval: Number.NaN }, "Runs every must be a number."],
  ])("%s", (_name, settings, expected) => {
    expect(numberSettingsProblem(SCHEDULE, settings)).toBe(expected);
  });

  test("a field with only one bound says which", () => {
    expect(numberSettingsProblem([{ id: "n", label: "N", type: "number", min: 2 }], { n: 1 })).toBe(
      "N must be 2 or more."
    );
    expect(numberSettingsProblem([{ id: "n", label: "N", type: "number", max: 2 }], { n: 3 })).toBe(
      "N must be 2 or less."
    );
  });

  test("entries that aren't fields are skipped", () => {
    expect(numberSettingsProblem([null, "x", { type: "number" }], { interval: 0 })).toBeNull();
  });
});
