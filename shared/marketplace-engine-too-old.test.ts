import { describe, expect, test } from "bun:test";
import { engineTooOldMessage } from "./marketplace-engine-too-old";

describe("engineTooOldMessage", () => {
  const cases: Array<[string, string, string]> = [
    [
      "a release and a prerelease",
      'module "mod" requires engine 0.90.0 or newer, but the engine is 0.88.0-rc.1',
      "This module needs woofx3 0.90.0 or newer; yours is on 0.88.0-rc.1.",
    ],
    [
      "a message that does not name the versions",
      "engine too old",
      "This module needs a newer version of woofx3 than yours. Update your woofx3, then try again.",
    ],
    [
      "an empty message",
      "",
      "This module needs a newer version of woofx3 than yours. Update your woofx3, then try again.",
    ],
  ];
  test.each(cases)("%s", (_name, message, expected) => {
    expect(engineTooOldMessage(message)).toBe(expected);
  });
});
