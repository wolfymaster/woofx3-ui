import { describe, expect, test } from "bun:test";
import { maxFileSizeProblem } from "./storage-limits";

describe("maxFileSizeProblem", () => {
  test.each([
    [1, true],
    [100, true],
    [5120, true],
    [0, false],
    [-5, false],
    [99999999, false],
    [5121, false],
    [1.5, false],
    [Number.NaN, false],
    ["100", false],
    [undefined, false],
  ])("%j is %s", (value, ok) => {
    expect(maxFileSizeProblem(value) === null).toBe(ok);
  });
});
