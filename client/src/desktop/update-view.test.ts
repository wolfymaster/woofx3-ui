import { describe, expect, test } from "bun:test";
import { downloadingText } from "./update-view";

describe("downloadingText", () => {
  test("names the version and the percent once the size is known", () => {
    expect(downloadingText({ kind: "downloading", version: "1.2.3", percent: 40 })).toBe(
      "Downloading woofx3 1.2.3… 40%"
    );
  });

  test("names only the version while the size is unknown", () => {
    expect(downloadingText({ kind: "downloading", version: "1.2.3", percent: null })).toBe("Downloading woofx3 1.2.3…");
  });
});
