import { describe, expect, test } from "bun:test";
import { engineTooOldMessage } from "./marketplace-engine-too-old";

describe("engineTooOldMessage", () => {
  const cases: Array<[string, string, string]> = [
    [
      "a release and a prerelease",
      'module "mod" requires engine 0.90.0 or newer, but the engine is 0.88.0-rc.1',
      "This add-on needs woofx3 0.90.0 or newer; your engine is on 0.88.0-rc.1.",
    ],
    [
      "a message that does not name the versions",
      "engine too old",
      "This add-on needs a newer woofx3 than your engine is running. Update your engine, then try again.",
    ],
    [
      "an empty message",
      "",
      "This add-on needs a newer woofx3 than your engine is running. Update your engine, then try again.",
    ],
  ];
  test.each(cases)("%s", (_name, message, expected) => {
    expect(engineTooOldMessage(message)).toBe(expected);
  });
});
